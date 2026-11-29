import type { Metadata } from "next";
import { PendingPaymentsView } from "@/components/app/billing/pending-payments-view";
import { requireUser } from "@/lib/auth/session";
import { loadBookingList, loadResortNames } from "@/lib/bookings/data";
import type { BookingFilter } from "@/lib/bookings/list";

export const metadata: Metadata = { title: "Pending Payments" };

const PENDING_FILTER: BookingFilter = {
  q: "",
  resort: null,
  status: null,
  dateType: "booking",
  from: null,
  to: null,
  coCategory: null,
  method: null,
  hasPending: true,
  hasWaiting: false,
  refundDue: false,
  adjusted: false,
  page: 1,
  problem: null,
};

export default async function PaymentsPage() {
  await requireUser();
  const [list, resortNames] = await Promise.all([
    loadBookingList(PENDING_FILTER),
    loadResortNames(),
  ]);
  return (
    <PendingPaymentsView
      rows={list.ok ? list.data.rows : []}
      resortNames={resortNames}
    />
  );
}
