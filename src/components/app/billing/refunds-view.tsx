import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { formatPaise } from "@/lib/money";
import { formatDisplayDate } from "@/lib/dates";
import type { MoneyRow } from "@/lib/payments/data";
import { cn } from "@/lib/utils";

const REFUND_STATUS_STYLE: Record<
  MoneyRow["status"],
  { label: string; cls: string; dot: string }
> = {
  approved: {
    label: "Processed",
    cls: "bg-approved-soft text-approved",
    dot: "bg-approved",
  },
  waiting: {
    label: "Pending",
    cls: "bg-waiting-soft text-waiting",
    dot: "bg-waiting",
  },
  rejected: {
    label: "Rejected",
    cls: "bg-rejected-soft text-rejected",
    dot: "bg-rejected",
  },
  reversed: {
    label: "Reversed",
    cls: "bg-reversed-soft text-reversed",
    dot: "bg-reversed",
  },
};

/**
 * Refunds, instant-settled: Resort Manager (billing) skips the approval step, so a refund recorded here is
 * "Processed" immediately (the self-approval path the full app already audits). "Pending"/"Rejected"/"Reversed"
 * still show correctly for the rare case the auto-approve step itself failed, or a refund was later reversed.
 */
export function RefundsView({ rows }: { rows: MoneyRow[] }) {
  const totalAmount = rows
    .filter((r) => r.status === "approved")
    .reduce((sum, r) => sum + r.amountP, 0);
  const pendingCount = rows.filter((r) => r.status === "waiting").length;

  return (
    <main className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div className="grid gap-1">
          <h1 className="text-xl font-semibold">Refunds</h1>
          <p className="text-sm text-muted-foreground">
            Refund history, and issuing new refunds against existing bills.
          </p>
        </div>
        <Link href="/refunds/new" className={cn(buttonVariants())}>
          Initiate refund
        </Link>
      </header>

      <section aria-label="Refunds summary" className="grid gap-4 sm:grid-cols-3">
        <article className="rounded-md border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">
            Total refund amount
          </div>
          <div className="mt-1 text-xl font-semibold tabular-nums">
            {formatPaise(totalAmount)}
          </div>
        </article>
        <article className="rounded-md border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">
            Total refund transactions
          </div>
          <div className="mt-1 text-xl font-semibold tabular-nums">
            {rows.length}
          </div>
        </article>
        <article className="rounded-md border bg-card p-4">
          <div className="text-xs font-medium text-muted-foreground">
            Pending refunds
          </div>
          <div className="mt-1 text-xl font-semibold tabular-nums">
            {pendingCount}
          </div>
        </article>
      </section>

      <section aria-label="Refund history" className="grid gap-3">
        {rows.length === 0 ? (
          <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">
            No refunds recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-left">
              <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Refund ID
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Bill No.
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Customer
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Refund date
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Amount
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Reason
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => {
                  const st = REFUND_STATUS_STYLE[r.status];
                  return (
                    <tr key={r.id} className="hover:bg-muted/40">
                      <td className="px-4 py-2 font-mono text-xs tabular-nums">
                        {r.code}
                      </td>
                      <td className="px-4 py-2 font-mono text-xs tabular-nums">
                        {r.bookingCode}
                      </td>
                      <td className="px-4 py-2 text-sm">{r.guestName}</td>
                      <td className="px-4 py-2 text-sm text-muted-foreground tabular-nums">
                        {formatDisplayDate(r.date)}
                      </td>
                      <td className="px-4 py-2 text-right text-sm tabular-nums">
                        {formatPaise(r.amountP)}
                      </td>
                      <td className="px-4 py-2 text-sm text-muted-foreground">
                        {r.reason ?? "—"}
                      </td>
                      <td className="px-4 py-2">
                        <span
                          role="status"
                          className={cn(
                            "inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium",
                            st.cls,
                          )}
                        >
                          <span
                            className={cn("size-1.5 rounded-full", st.dot)}
                            aria-hidden="true"
                          />
                          {st.label}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-right">
                        <Link
                          href={`/refunds/${r.id}`}
                          className="text-sm underline-offset-4 hover:underline"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
