import Link from "next/link";
import {
  DollarSign,
  Clock,
  Plus,
  RotateCcw,
  ReceiptText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatPaise } from "@/lib/money";
import { formatDisplayDate } from "@/lib/dates";
import { splitIst } from "@/lib/bookings/form";
import type { Summary } from "@/lib/dashboard/model";
import type { BookingRow } from "@/lib/bookings/data";
import { billStatus, StatusBadge } from "@/components/app/billing/bill-status";

function stayRange(checkInAt: string, checkOutAt: string): string {
  const inn = splitIst(checkInAt);
  const out = splitIst(checkOutAt);
  if (!inn.date || !out.date) return "—";
  return `${formatDisplayDate(inn.date)} – ${formatDisplayDate(out.date)}`;
}

/**
 * The Billing dashboard (Resort Manager billing product, replacing the former full operations dashboard):
 * three KPI cards (billed revenue, pending payments, refunds issued) and a recent guest bills table.
 */
export function BillingView({
  summary,
  rows,
  resortNames,
}: {
  summary: Summary | null;
  rows: BookingRow[];
  resortNames: Map<string, string>;
}) {
  return (
    <main className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div className="grid gap-1">
          <h1 className="text-xl font-semibold">Billing</h1>
          <p className="text-sm text-muted-foreground">
            Manage guest bills, generate invoices, and monitor payment
            settlements across all resort properties.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="min-h-11" disabled>
            Export CSV
          </Button>
          <Button asChild className="min-h-11">
            <Link href="/bookings/new">
              <Plus className="size-4" aria-hidden="true" />
              New bill
            </Link>
          </Button>
        </div>
      </header>

      <section
        aria-label="Billing summary"
        className="grid gap-4 sm:grid-cols-3"
      >
        <article className="flex flex-col justify-between gap-2 rounded-md border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Monthly billed revenue
            </span>
            <DollarSign
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          </div>
          <span className="text-2xl font-semibold tabular-nums">
            {summary ? formatPaise(summary.expectedPaise) : "—"}
          </span>
        </article>
        <article className="flex flex-col justify-between gap-2 rounded-md border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Pending payments
            </span>
            <Clock className="size-4 text-muted-foreground" aria-hidden="true" />
          </div>
          <span className="text-2xl font-semibold tabular-nums">
            {summary ? formatPaise(summary.pendingPaise) : "—"}
          </span>
        </article>
        <article className="flex flex-col justify-between gap-2 rounded-md border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Refunds issued
            </span>
            <RotateCcw
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          </div>
          <span className="text-2xl font-semibold tabular-nums">
            {summary ? formatPaise(summary.refundsPaise) : "—"}
          </span>
        </article>
      </section>

      <section aria-label="Recent guest bills" className="grid gap-3">
        <h2 className="text-lg font-semibold">Recent guest bills</h2>
        {rows.length === 0 ? (
          <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">
            No bills yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-left">
              <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Invoice
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Guest &amp; Resort
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Stay dates
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Amount
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2 font-mono text-xs tabular-nums">
                      {r.code}
                    </td>
                    <td className="px-4 py-2">
                      <div className="text-sm">{r.guestName}</div>
                      <div className="text-xs text-muted-foreground">
                        {resortNames.get(r.resortId) ?? "—"}
                      </div>
                    </td>
                    <td className="px-4 py-2 text-sm text-muted-foreground tabular-nums">
                      {stayRange(r.checkInAt, r.checkOutAt)}
                    </td>
                    <td className="px-4 py-2">
                      <StatusBadge status={billStatus(r)} />
                    </td>
                    <td className="px-4 py-2 text-right text-sm tabular-nums">
                      {formatPaise(r.dueP)}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Link
                        href={`/bookings/${r.id}`}
                        className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline"
                      >
                        <ReceiptText className="size-3.5" aria-hidden="true" />
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
