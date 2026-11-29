import type { Metadata } from "next";
import { MonthlyBillsView } from "@/components/app/billing/monthly-bills-view";
import { requireUser } from "@/lib/auth/session";
import { loadBookingList, loadResortNames } from "@/lib/bookings/data";
import { loadSummary } from "@/lib/dashboard/data";
import { parseDashboardFilter } from "@/lib/dashboard/filters";
import type { BookingFilter } from "@/lib/bookings/list";

export const metadata: Metadata = { title: "Monthly Bills" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const ALL_BILLS_FILTER: BookingFilter = {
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

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireUser();
  const dashboardFilter = parseDashboardFilter(await searchParams);
  const [list, resortNames, summary] = await Promise.all([
    loadBookingList(ALL_BILLS_FILTER),
    loadResortNames(),
    loadSummary(dashboardFilter),
  ]);
  return (
    <MonthlyBillsView
      rows={list.ok ? list.data.rows : []}
      resortNames={resortNames}
      monthlyRevenuePaise={summary.ok ? summary.data.expectedPaise : 0}
    />
  );
}
