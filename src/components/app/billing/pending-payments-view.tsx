import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { formatPaise } from "@/lib/money";
import type { BookingRow } from "@/lib/bookings/data";
import { billStatus, StatusBadge } from "@/components/app/billing/bill-status";
import { cn } from "@/lib/utils";

/**
 * Bills that still have a balance due — the same booking data Monthly Bills uses, filtered to the ones a
 * front-desk/billing person actually needs to chase. "Collect Payment" reuses the existing Add Payment screen,
 * which now settles instantly (no separate approval step) per the simplified billing workflow.
 */
export function PendingPaymentsView({
  rows,
  resortNames,
}: {
  rows: BookingRow[];
  resortNames: Map<string, string>;
}) {
  const pending = rows.filter((r) => billStatus(r) === "pending");
  const totalOutstanding = pending.reduce((sum, r) => sum + r.pendingP, 0);
  const openBills = pending.filter((r) => r.approvedP === 0).length;
  const partiallyPaid = pending.length - openBills;
  const customersWithPending = new Set(pending.map((r) => r.guestId)).size;

  return (
    <main className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <header className="grid gap-1 border-b pb-4">
        <h1 className="text-xl font-semibold">Pending Payments</h1>
        <p className="text-sm text-muted-foreground">
          Bills that still have a balance due, oldest first.
        </p>
      </header>

      <section
        aria-label="Pending payments summary"
        className="grid gap-4 sm:grid-cols-4"
      >
        {[
          { label: "Total outstanding", value: formatPaise(totalOutstanding) },
          { label: "Open bills", value: String(openBills) },
          { label: "Partially paid bills", value: String(partiallyPaid) },
          {
            label: "Customers with pending",
            value: String(customersWithPending),
          },
        ].map((card) => (
          <article key={card.label} className="rounded-md border bg-card p-4">
            <div className="text-xs font-medium text-muted-foreground">
              {card.label}
            </div>
            <div className="mt-1 text-xl font-semibold tabular-nums">
              {card.value}
            </div>
          </article>
        ))}
      </section>

      <section aria-label="Pending bills" className="grid gap-3">
        {pending.length === 0 ? (
          <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">
            Nothing pending — every bill is settled.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-left">
              <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Bill number
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Customer
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Total amount
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Paid amount
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Pending amount
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {pending.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2">
                      <div className="font-mono text-xs tabular-nums">
                        {r.code}
                      </div>
                      <StatusBadge status={billStatus(r)} />
                    </td>
                    <td className="px-4 py-2">
                      <div className="text-sm">{r.guestName}</div>
                      <div className="text-xs text-muted-foreground">
                        {resortNames.get(r.resortId) ?? "—"}
                      </div>
                    </td>
                    <td className="px-4 py-2 text-right text-sm tabular-nums">
                      {formatPaise(r.dueP)}
                    </td>
                    <td className="px-4 py-2 text-right text-sm tabular-nums">
                      {formatPaise(r.approvedP)}
                    </td>
                    <td className="px-4 py-2 text-right text-sm font-medium tabular-nums">
                      {formatPaise(r.pendingP)}
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex justify-end gap-2">
                        <Link
                          href={`/bookings/${r.id}`}
                          className={cn(
                            buttonVariants({ variant: "outline", size: "sm" }),
                          )}
                        >
                          View
                        </Link>
                        <Link
                          href={`/payments/new?booking=${r.id}`}
                          className={cn(buttonVariants({ size: "sm" }))}
                        >
                          Collect payment
                        </Link>
                      </div>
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
