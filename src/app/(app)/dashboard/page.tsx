import { BillingView } from "@/components/app/billing/billing-view";
import { loadBookingList, loadResortNames } from "@/lib/bookings/data";
import { loadSummary } from "@/lib/dashboard/data";
import { parseDashboardFilter } from "@/lib/dashboard/filters";
import type { BookingFilter } from "@/lib/bookings/list";
import { requireUser } from "@/lib/auth/session";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const RECENT_BILLS_FILTER: BookingFilter = {
  q: "",
  resort: null,
  status: null,
  dateType: "booking",
  from: null,
  to: null,
  coCategory: null,
  method: null,
  hasPending: false,
  hasWaiting: false,
  refundDue: false,
  adjusted: false,
  page: 1,
  problem: null,
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireUser();
  const filter = parseDashboardFilter(await searchParams);

  const [summary, recent, resortNames] = await Promise.all([
    loadSummary(filter),
    loadBookingList(RECENT_BILLS_FILTER),
    loadResortNames(),
  ]);

  return (
    <BillingView
      summary={summary.ok ? summary.data : null}
      rows={recent.ok ? recent.data.rows.slice(0, 6) : []}
      resortNames={resortNames}
    />
  );
}
