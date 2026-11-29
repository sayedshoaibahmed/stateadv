import { cn } from "@/lib/utils";
import type { BookingRow } from "@/lib/bookings/data";

/**
 * The Resort Manager (billing) product's simplified 3-state bill status, derived from the same financial figures
 * the full app already computes per booking (never stored separately): a cancelled/no-show booking is shown as
 * Refunded, otherwise Pending while anything is still due, else Paid.
 */
export type BillStatus = "paid" | "pending" | "refunded";

export function billStatus(row: Pick<BookingRow, "status" | "pendingP">): BillStatus {
  if (row.status === "cancelled" || row.status === "no_show") return "refunded";
  return row.pendingP > 0 ? "pending" : "paid";
}

export const BILL_STATUS_LABEL: Record<BillStatus, string> = {
  paid: "Paid",
  pending: "Pending",
  refunded: "Refunded",
};

export function StatusBadge({ status }: { status: BillStatus }) {
  const cls =
    status === "paid"
      ? "bg-approved-soft text-approved"
      : status === "pending"
        ? "bg-waiting-soft text-waiting"
        : "bg-rejected-soft text-rejected";
  const dot =
    status === "paid"
      ? "bg-approved"
      : status === "pending"
        ? "bg-waiting"
        : "bg-rejected";
  return (
    <span
      role="status"
      className={cn(
        "inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium",
        cls,
      )}
    >
      <span className={cn("size-1.5 rounded-full", dot)} aria-hidden="true" />
      {BILL_STATUS_LABEL[status]}
    </span>
  );
}
