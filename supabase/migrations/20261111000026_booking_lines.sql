-- =============================================================================
-- 26 MULTI-RESORT BILLS (owner requirement 2026-11-29)
--
-- A single bill may now cover a stay split across SEVERAL resorts: for example 3 nights at one
-- resort then 2 at another, each leg with its own tariff and headcount. Until now `bookings` held
-- exactly one resort_id + one tariff_per_person_paise + one pax + one nights value per row; that
-- stays true for an ordinary (single-resort) booking, created through create_booking exactly as
-- before. A booking spanning several resorts instead keeps one row per leg in booking_lines.
--
-- bookings.resort_id / tariff_per_person_paise / pax / nights / base_amount_paise, for a multi-line
-- booking, hold the AGGREGATE across its lines (resort_id = line 1's resort, used for the Booking
-- ID and so every payment/refund is still attributed to one resort for revenue reporting - the
-- owner approved not apportioning a split bill's payments across resorts). pax = the largest
-- concurrent headcount across legs; nights = sum of the legs' nights (legs are sequential in time);
-- base_amount_paise = sum of the legs' amounts.
--
-- Editing a multi-resort booking is out of scope here (same as the app already does for anything
-- it does not yet support editing): the edit screen redirects such a booking back to its view page.
-- =============================================================================

create table public.booking_lines (
  id                      uuid primary key default gen_random_uuid(),
  booking_id              uuid     not null references public.bookings (id) on delete restrict,
  line_no                 int      not null,
  resort_id               uuid     not null references public.resorts (id) on delete restrict,
  tariff_per_person_paise bigint   not null,
  pax                     int      not null,
  nights                  int      not null,          -- number of days of this leg of the stay
  base_amount_paise       bigint   not null,           -- pax x tariff (x nights if per night)
  created_at              timestamptz not null default now(),
  created_by              uuid references public.user_profiles (id),

  constraint booking_lines_line_key   unique (booking_id, line_no),
  constraint booking_lines_line_no    check (line_no between 1 and 10),
  constraint booking_lines_pax        check (pax between 1 and 1000),
  constraint booking_lines_nights     check (nights between 1 and 366),
  constraint booking_lines_amounts    check (tariff_per_person_paise between 0 and 1000000000000000
                                             and base_amount_paise between 0 and 1000000000000000)
);
create index booking_lines_booking_idx on public.booking_lines (booking_id);
create index booking_lines_resort_idx  on public.booking_lines (resort_id);

alter table public.booking_lines enable row level security;
create policy "active users can read" on public.booking_lines
  for select to authenticated using ((select public.is_active_user()));
revoke all on public.booking_lines from public, anon, authenticated;
grant select on public.booking_lines to authenticated;

create trigger trg_00_no_delete    before delete   on public.booking_lines for each row       execute function public.prevent_delete();
create trigger trg_00_no_truncate  before truncate on public.booking_lines for each statement execute function public.prevent_truncate();
create trigger trg_01_append_only  before update   on public.booking_lines for each row       execute function public.prevent_update();
create trigger trg_20_stamp_created before insert  on public.booking_lines for each row       execute function public.stamp_created();
create trigger trg_90_audit after insert or update on public.booking_lines for each row       execute function public.audit_row_change();

-- ---------------------------------------------------------------------------
-- The single-line pricing formula only applies to a single-line booking; a multi-line booking is
-- checked against its lines instead (deferred trigger below, same approach as the rest of this
-- schema's "books must balance at commit" checks).
-- ---------------------------------------------------------------------------
alter table public.bookings add column line_count smallint not null default 1;
alter table public.bookings add constraint bookings_line_count_range check (line_count between 1 and 10);

-- DESTRUCTIVE-APPROVED: replacing this check so a booking can hold several resort lines; every existing row has
-- line_count = 1 by default, so the formula stays exactly as strict as before for them - no data at risk.
alter table public.bookings drop constraint bookings_base_formula;
alter table public.bookings add constraint bookings_base_formula check (
  line_count > 1
  or base_amount_paise = pax * tariff_per_person_paise *
    (case when pricing_method = 'per_person_per_night' then nights else 1 end)
);

create function public.check_booking_lines()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  b    public.bookings;
  t    record;
begin
  if tg_table_name = 'bookings' then v_id := new.id; else v_id := new.booking_id; end if;
  select * into b from public.bookings where id = v_id;
  select count(*)::int as n, coalesce(max(x.pax), 0) as pax, coalesce(sum(x.nights), 0) as nights,
         coalesce(sum(x.base_amount_paise), 0) as amount,
         count(*) filter (where x.base_amount_paise <> x.pax * x.tariff_per_person_paise *
                            (case when b.pricing_method = 'per_person_per_night' then x.nights else 1 end)) as wrong
    into t
    from public.booking_lines x where x.booking_id = v_id;
  if b.line_count = 1 then
    if t.n <> 0 then
      raise exception 'BOOKING_LINES_MISMATCH' using detail = 'A single-resort booking has no separate lines.';
    end if;
  elsif t.n <> b.line_count or t.pax <> b.pax or t.nights <> b.nights or t.amount <> b.base_amount_paise or t.wrong <> 0 then
    raise exception 'BOOKING_LINES_MISMATCH'
      using detail = 'The resort lines do not add up to the booking. The dates and amounts of such a booking cannot be edited yet.';
  end if;
  return null;
end
$$;
revoke all on function public.check_booking_lines() from public, anon, authenticated;

create constraint trigger trg_99_lines after insert or update on public.bookings
  deferrable initially deferred for each row execute function public.check_booking_lines();
create constraint trigger trg_99_lines after insert on public.booking_lines
  deferrable initially deferred for each row execute function public.check_booking_lines();

-- ---------------------------------------------------------------------------
-- create_booking_lines: create a booking spanning 2 to 10 resort legs. Same shell as create_booking
-- (migration 14) - idempotency key, guest lookup, C/O, stay type, payment plan - but payload carries
-- "lines": [{resort_id, tariff_paise, pax, nights}, ...] instead of a single resort_id/tariff_paise/pax,
-- and no check_out_at: it is derived as check_in_at + the sum of the lines' nights, so the date on the
-- bill always matches what the lines actually add up to.
-- ---------------------------------------------------------------------------
create function public.create_booking_lines(p_payload jsonb, p_plan jsonb, p_idem uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  ex         record;
  v_guest    public.guests;
  v_guest_id uuid := public.pl_uuid(p_payload, 'guest_id');
  v_cat      smallint := public.pl_bigint(p_payload, 'co_category_id');
  v_method   public.pricing_method;
  v_in       timestamptz := public.pl_timestamptz(p_payload, 'check_in_at');
  v_date     date := coalesce(public.pl_date(p_payload, 'booking_date'), public.today_ist());
  v_extra    bigint := public.pl_bigint(p_payload, 'extra_charges_paise', 0);
  v_disc     bigint := public.pl_bigint(p_payload, 'discount_paise', 0);
  v_adj      bigint := public.pl_bigint(p_payload, 'manual_adjustment_paise', 0);
  v_adj_why  text   := public.pl_text(p_payload, 'manual_adjustment_reason');
  v_stay     smallint := public.pl_bigint(p_payload, 'stay_type_id');
  v_lines    jsonb  := p_payload -> 'lines';
  v_n        int;
  v_line     jsonb;
  v_resort   uuid;
  v_pax      bigint;
  v_tariff   bigint;
  v_nights   bigint;
  v_base_i   numeric;
  v_sum_nights bigint := 0;
  v_max_pax  bigint := 0;
  v_base     numeric := 0;
  v_amounts  bigint[] := '{}';
  v_resorts  uuid[] := '{}';
  v_resort1  uuid;
  v_co       record;
  v_code     record;
  v_id       uuid := gen_random_uuid();
  v_rev      uuid := gen_random_uuid();
  v_plan_sum bigint;
  v_final    numeric;
  v_out      timestamptz;
  i          int;
  v_cap      constant numeric := 1000000000000000;
begin
  perform public.require_active_user();
  if p_idem is null then
    raise exception 'INVALID_INPUT' using detail = 'The form did not send its save key.';
  end if;
  select b.id, b.booking_code into ex from public.bookings b where b.idempotency_key = p_idem;
  if found then
    return jsonb_build_object('id', ex.id, 'booking_code', ex.booking_code, 'duplicate', true);
  end if;

  if v_lines is null or jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) not between 2 and 10 then
    raise exception 'INVALID_INPUT' using detail = 'Please enter between 2 and 10 resort lines.';
  end if;
  v_n := jsonb_array_length(v_lines);

  if v_in is null then
    raise exception 'INVALID_DATES' using detail = 'Please choose a check-in date.';
  end if;

  begin
    v_method := public.pl_text(p_payload, 'pricing_method')::public.pricing_method;
  exception when invalid_text_representation then
    raise exception 'INVALID_INPUT' using detail = 'Please choose the pricing method.';
  end;

  for i in 0 .. v_n - 1 loop
    v_line := v_lines -> i;
    v_resort := public.pl_uuid(v_line, 'resort_id');
    v_tariff := public.pl_bigint(v_line, 'tariff_paise');
    v_pax    := public.pl_bigint(v_line, 'pax');
    v_nights := public.pl_bigint(v_line, 'nights');
    if v_resort is null or not exists (select 1 from public.resorts r where r.id = v_resort and r.is_active) then
      raise exception 'RESORT_INACTIVE' using detail = format('Line %s needs an active resort.', i + 1);
    end if;
    if v_pax is null or v_pax not between 1 and 1000 then
      raise exception 'INVALID_INPUT' using detail = format('Line %s needs the number of people (1 to 1000).', i + 1);
    end if;
    if v_nights is null or v_nights not between 1 and 366 then
      raise exception 'INVALID_INPUT' using detail = format('Line %s needs the number of days (1 to 366).', i + 1);
    end if;
    if v_tariff is null or v_tariff not between 0 and 1000000000000000 then
      raise exception 'INVALID_INPUT' using detail = format('Line %s has a tariff that is out of range.', i + 1);
    end if;
    v_base_i := v_pax::numeric * v_tariff::numeric *
                (case when v_method = 'per_person_per_night' then v_nights else 1 end);
    if v_base_i > v_cap then
      raise exception 'AMOUNT_TOO_LARGE';
    end if;
    if i = 0 then v_resort1 := v_resort; end if;
    v_sum_nights := v_sum_nights + v_nights;
    v_max_pax := greatest(v_max_pax, v_pax);
    v_base := v_base + v_base_i;
    v_amounts := v_amounts || v_base_i::bigint;
    v_resorts := v_resorts || v_resort;
  end loop;

  v_out := v_in + (v_sum_nights || ' days')::interval;

  if v_disc < 0 or v_disc > v_base + v_extra then
    raise exception 'DISCOUNT_TOO_LARGE' using detail = 'The discount cannot be more than the total amount.';
  end if;
  if v_adj <> 0 and length(btrim(coalesce(v_adj_why, ''))) < 5 then
    raise exception 'ADJUSTMENT_REASON_REQUIRED' using detail = 'Please give a reason of at least 5 characters for changing the final amount.';
  end if;
  v_final := v_base + v_extra - v_disc + v_adj;
  if v_final < 0 then
    raise exception 'FINAL_NEGATIVE' using detail = 'The final amount cannot be below zero.';
  end if;

  if v_guest_id is not null then
    select * into v_guest from public.guests where id = v_guest_id;
    if not found then raise exception 'NOT_FOUND' using detail = 'Guest not found.'; end if;
  else
    v_guest_id := public.upsert_guest(null, public.pl_text(p_payload, 'guest_name'), public.pl_text(p_payload, 'guest_mobile'),
                                      public.pl_text(p_payload, 'guest_email'));
    select * into v_guest from public.guests where id = v_guest_id;
  end if;

  if v_date not between date '2000-01-01' and date '2100-12-31' then
    raise exception 'INVALID_INPUT' using detail = 'The booking date is not valid.';
  end if;
  perform public.check_stay_type(v_stay);
  select * into v_co from public.resolve_co(v_cat, public.pl_uuid(p_payload, 'co_entry_id'), public.pl_text(p_payload, 'co_name'), true);

  select sum(x.amount_paise) into v_plan_sum from public.parse_plan(p_plan) x;
  if coalesce(v_plan_sum, 0) <> v_final::bigint then
    raise exception 'PLAN_TOTAL_MISMATCH'
      using detail = format('The payment plan adds up to %s paise but the final amount is %s paise.', coalesce(v_plan_sum, 0), v_final::bigint);
  end if;

  select * into v_code from public.next_booking_code(v_resort1, v_date);

  begin
    insert into public.bookings
      (id, booking_code, resort_id, booking_year, booking_seq, guest_id, guest_name, guest_mobile, pax,
       co_category_id, co_entry_id, co_name, stay_type_id, booking_date, check_in_at, check_out_at, nights,
       pricing_method, tariff_per_person_paise, base_amount_paise, extra_charges_paise, extra_charges_note,
       discount_paise, manual_adjustment_paise, manual_adjustment_reason, remarks, idempotency_key, line_count)
    values
      (v_id, v_code.booking_code, v_resort1, v_code.booking_year, v_code.booking_seq, v_guest.id, v_guest.full_name, v_guest.mobile, v_max_pax::int,
       v_cat, v_co.out_entry, v_co.out_name, v_stay,
       v_date, v_in, v_out, v_sum_nights::int,
       v_method, public.pl_bigint(v_lines -> 0, 'tariff_paise'), v_base::bigint, v_extra, public.pl_text(p_payload, 'extra_charges_note'),
       v_disc, v_adj, v_adj_why, public.pl_text(p_payload, 'remarks'), p_idem, v_n::smallint);
  exception when unique_violation then
    select b.id, b.booking_code into ex from public.bookings b where b.idempotency_key = p_idem;
    if found then
      return jsonb_build_object('id', ex.id, 'booking_code', ex.booking_code, 'duplicate', true);
    end if;
    raise;
  end;

  for i in 0 .. v_n - 1 loop
    v_line := v_lines -> i;
    insert into public.booking_lines (booking_id, line_no, resort_id, tariff_per_person_paise, pax, nights, base_amount_paise)
    values (v_id, i + 1, v_resorts[i + 1], public.pl_bigint(v_line, 'tariff_paise'), public.pl_bigint(v_line, 'pax'),
            public.pl_bigint(v_line, 'nights'), v_amounts[i + 1]);
  end loop;

  insert into public.payment_plan_revisions (id, booking_id, revision_no, source, amount_due_before, amount_due_after, locked_total_paise)
  values (v_rev, v_id, 1, 'created', null, v_final::bigint, 0);
  insert into public.payment_schedules (booking_id, revision_id, line_no, label, due_date, amount_paise)
  select v_id, v_rev, x.line_no, x.label, x.due_date, x.amount_paise from public.parse_plan(p_plan) x;

  perform public.queue_pdf_job(v_id, 'booking created');
  return jsonb_build_object('id', v_id, 'booking_code', v_code.booking_code, 'duplicate', false);
end
$$;
revoke all on function public.create_booking_lines(jsonb, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.create_booking_lines(jsonb, jsonb, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The new Billing screen's Care Of dropdown shows Agent, Partner and Direct. "Own" (seeded as a
-- starting example in migration 17) is switched off here, not deleted - a Manager can switch it
-- back on from Settings any time, and any booking that already used it keeps showing it fine.
-- ---------------------------------------------------------------------------
update public.co_categories set is_active = false where lower(name) = 'own';
