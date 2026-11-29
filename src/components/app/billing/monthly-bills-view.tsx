"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatPaise } from "@/lib/money";
import { formatDisplayDate } from "@/lib/dates";
import type { BookingRow } from "@/lib/bookings/data";
import {
  billStatus,
  StatusBadge,
  type BillStatus,
} from "@/components/app/billing/bill-status";

const input =
  "min-h-11 w-full rounded border bg-background px-2 text-sm sm:w-auto";

export function MonthlyBillsView({
  rows,
  resortNames,
  monthlyRevenuePaise,
}: {
  rows: BookingRow[];
  resortNames: Map<string, string>;
  monthlyRevenuePaise: number;
}) {
  const [q, setQ] = useState("");
  const [resort, setResort] = useState("all");
  const [status, setStatus] = useState<"all" | BillStatus>("all");

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (resort !== "all" && r.resortId !== resort) return false;
      const st = billStatus(r);
      if (status !== "all" && st !== status) return false;
      if (
        needle &&
        !(
          r.code.toLowerCase().includes(needle) ||
          r.guestName.toLowerCase().includes(needle) ||
          r.guestMobile.toLowerCase().includes(needle)
        )
      )
        return false;
      return true;
    });
  }, [rows, q, resort, status]);

  const fullyPaid = rows.filter((r) => billStatus(r) === "paid").length;
  const partiallyPaid = rows.filter((r) => billStatus(r) === "pending").length;

  return (
    <main className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <header className="grid gap-1 border-b pb-4">
        <h1 className="text-xl font-semibold">Monthly Bills</h1>
        <p className="text-sm text-muted-foreground">
          Browse and filter every bill for the current period.
        </p>
      </header>

      <section
        aria-label="Monthly bills summary"
        className="grid gap-4 sm:grid-cols-4"
      >
        {[
          { label: "Monthly revenue", value: formatPaise(monthlyRevenuePaise) },
          { label: "Total bills", value: String(rows.length) },
          { label: "Fully paid bills", value: String(fullyPaid) },
          { label: "Partially paid bills", value: String(partiallyPaid) },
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

      <section aria-label="Bills" className="grid gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="grid min-w-0 flex-1 gap-1">
            <label htmlFor="mb-q" className="text-sm font-medium">
              Search
            </label>
            <input
              id="mb-q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Bill no., customer or mobile"
              className={input}
            />
          </div>
          <div className="grid gap-1">
            <label htmlFor="mb-resort" className="text-sm font-medium">
              Resort
            </label>
            <select
              id="mb-resort"
              value={resort}
              onChange={(e) => setResort(e.target.value)}
              className={input}
            >
              <option value="all">All resorts</option>
              {[...resortNames.entries()].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1">
            <label htmlFor="mb-status" className="text-sm font-medium">
              Status
            </label>
            <select
              id="mb-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as "all" | BillStatus)}
              className={input}
            >
              <option value="all">All statuses</option>
              <option value="paid">Fully paid</option>
              <option value="pending">Partially paid</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">
            No bills match.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-left">
              <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Bill No.
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Date
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Customer
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Mobile
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Total
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Paid
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Balance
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
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2 font-mono text-xs tabular-nums">
                      {r.code}
                    </td>
                    <td className="px-4 py-2 text-sm text-muted-foreground tabular-nums">
                      {formatDisplayDate(r.bookingDate)}
                    </td>
                    <td className="px-4 py-2 text-sm">{r.guestName}</td>
                    <td className="px-4 py-2 text-sm text-muted-foreground tabular-nums">
                      {r.guestMobile}
                    </td>
                    <td className="px-4 py-2 text-right text-sm tabular-nums">
                      {formatPaise(r.dueP)}
                    </td>
                    <td className="px-4 py-2 text-right text-sm tabular-nums">
                      {formatPaise(r.approvedP)}
                    </td>
                    <td className="px-4 py-2 text-right text-sm tabular-nums">
                      {formatPaise(r.pendingP)}
                    </td>
                    <td className="px-4 py-2">
                      <StatusBadge status={billStatus(r)} />
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Link
                        href={`/bookings/${r.id}`}
                        className="text-sm underline-offset-4 hover:underline"
                      >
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
