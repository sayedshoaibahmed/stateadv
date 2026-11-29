import type { Metadata } from "next";
import { NewBillForm } from "@/components/app/billing/new-bill-form";
import { ErrorState } from "@/components/app/states";
import { requireUser } from "@/lib/auth/session";
import { loadFormOptions } from "@/lib/bookings/data";
import { isIsoDate } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Billing" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function NewBillPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireUser();
  const sp = await searchParams;
  const options = await loadFormOptions();

  // "New bill for this guest" from a guest page
  let initialGuest: { id: string; name: string; mobile: string } | null = null;
  const guestParam = Array.isArray(sp.guest) ? sp.guest[0] : sp.guest;
  if (
    guestParam &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      guestParam,
    )
  ) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("guests")
      .select("id, full_name, mobile")
      .eq("id", guestParam)
      .maybeSingle();
    if (data)
      initialGuest = { id: data.id, name: data.full_name, mobile: data.mobile };
  }

  // "Add Booking for this date" from the calendar: the check-in date (and the resort of the first line) are filled in
  const checkinParam = Array.isArray(sp.checkin) ? sp.checkin[0] : sp.checkin;
  const initialCheckIn =
    checkinParam && isIsoDate(checkinParam) ? checkinParam : undefined;
  const resortParam = Array.isArray(sp.resort) ? sp.resort[0] : sp.resort;
  const initialResortId =
    resortParam &&
    options.ok &&
    options.data.resorts.some((r) => r.id === resortParam && r.active)
      ? resortParam
      : undefined;

  return (
    <main className="flex flex-1 flex-col gap-4 p-3 sm:p-4">
      {options.ok ? (
        <NewBillForm
          options={options.data}
          initialGuest={initialGuest}
          initialCheckIn={initialCheckIn}
          initialResortId={initialResortId}
        />
      ) : (
        <ErrorState
          title="The form could not be loaded"
          retryHref="/bookings/new"
        />
      )}
    </main>
  );
}
