/** A bill spanning two resorts (migration 26): create_booking_lines and its commit-time checks. BKL-01.. */
import { beforeAll, describe, expect, it } from "vitest";
import { expectDbError } from "./harness";
import { setupWorld, uid, type World } from "./fixtures";

let w: World;
beforeAll(async () => {
  w = await setupWorld();
});
const q = <T>(sql: string, p?: unknown[]) => w.db.q<T>(sql, p);
const as = <T>(fn: () => Promise<T>) =>
  w.db.as({ role: "authenticated", uid: w.manager }, fn);

async function payload(
  lines: Record<string, unknown>[],
  over: Record<string, unknown> = {},
) {
  const [{ today }] = await q<{ today: string }>(
    "select public.today_ist()::text as today",
  );
  return {
    guest_name: "Asha Verma",
    guest_mobile: "9876543210",
    co_category_id: w.cat.direct,
    stay_type_id: w.stayTypeId,
    pricing_method: "per_person_per_stay",
    check_in_at: `${today}T14:00:00+05:30`,
    lines,
    ...over,
  };
}
const line = (resort: string, over: Record<string, unknown> = {}) => ({
  resort_id: resort,
  tariff_paise: 150000,
  pax: 2,
  nights: 3,
  ...over,
});
const create = (p: unknown, plan: unknown[], key = uid()) =>
  as(async () => {
    const [r] = await q<{ r: { id: string; booking_code: string } }>(
      "select public.create_booking_lines($1::jsonb, $2::jsonb, $3) as r",
      [JSON.stringify(p), JSON.stringify(plan), key],
    );
    return r.r;
  });

describe("create_booking_lines", () => {
  it("BKL-01: 3 nights at A and 2 at B become one bill with the legs added up", async () => {
    const A = w.resorts.A.id;
    const B = w.resorts.B.id;
    // A: 2 people x 1,500 = 3,000 ; B: 4 people x 1,000 = 4,000 ; total 7,000
    const lines = [
      line(A),
      line(B, { tariff_paise: 100000, pax: 4, nights: 2 }),
    ];
    const r = await create(await payload(lines), [
      { label: "Balance", due_date: "2099-01-01", amount_paise: 700000 },
    ]);
    const [b] = await q<Record<string, string | number>>(
      `select resort_id, line_count, pax, nights, base_amount_paise::int as base, final_amount_paise::int as final,
              (check_out_at at time zone 'Asia/Kolkata')::date - (check_in_at at time zone 'Asia/Kolkata')::date as span
         from public.bookings where id = $1`,
      [r.id],
    );
    expect(b).toMatchObject({
      resort_id: A,
      line_count: 2,
      pax: 4,
      nights: 5,
      base: 700000,
      final: 700000,
      span: 5,
    });
    const rows = await q<{ resort_id: string; line_no: number }>(
      "select resort_id, line_no from public.booking_lines where booking_id = $1 order by line_no",
      [r.id],
    );
    expect(rows.map((x) => x.resort_id)).toEqual([A, B]);
  });

  it("BKL-02: pressing Save twice returns the same bill", async () => {
    const key = uid();
    const p = await payload([
      line(w.resorts.A.id),
      line(w.resorts.B.id, { nights: 1 }),
    ]);
    const plan = [
      { label: "Balance", due_date: "2099-01-01", amount_paise: 600000 },
    ];
    const first = await create(p, plan, key);
    const again = await create(p, plan, key);
    expect(again.id).toBe(first.id);
  });

  it("BKL-03: refused cleanly - one line, a switched-off resort, a plan that does not add up", async () => {
    const A = w.resorts.A.id;
    await expectDbError(create(await payload([line(A)]), []), "INVALID_INPUT");
    await q("update public.resorts set is_active = false where id = $1", [
      w.resorts.B.id,
    ]);
    await expectDbError(
      create(await payload([line(A), line(w.resorts.B.id)]), [
        { label: "Balance", due_date: "2099-01-01", amount_paise: 600000 },
      ]),
      "RESORT_INACTIVE",
    );
    await q("update public.resorts set is_active = true where id = $1", [
      w.resorts.B.id,
    ]);
    await expectDbError(
      create(await payload([line(A), line(w.resorts.B.id)]), [
        { label: "Balance", due_date: "2099-01-01", amount_paise: 1 },
      ]),
      "PLAN_TOTAL_MISMATCH",
    );
  });

  it("BKL-04: the lines are never changed or deleted afterwards", async () => {
    await expectDbError(
      q("delete from public.booking_lines"),
      "DELETE_NOT_ALLOWED",
    );
    await expectDbError(
      q("update public.booking_lines set pax = 9"),
      "RECORD_IS_APPEND_ONLY",
    );
  });
});
