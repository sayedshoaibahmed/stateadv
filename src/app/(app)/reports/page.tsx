import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import {
  Fold,
  LogoUploader,
  ResortForm,
  ResortSwitch,
  SearchList,
} from "@/components/app/settings-forms";
import { requireUser } from "@/lib/auth/session";
import {
  loadResorts as loadResortRevenue,
  loadSummary,
} from "@/lib/dashboard/data";
import { loadReportResorts } from "@/lib/reports/data";
import { parseDashboardFilter } from "@/lib/dashboard/filters";
import { formatPaise } from "@/lib/money";

export const metadata: Metadata = { title: "Reports & Resorts" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function ReportsResortsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireUser();
  const filter = parseDashboardFilter(await searchParams);

  const [summary, byResort, { resorts, locked }] = await Promise.all([
    loadSummary(filter),
    loadResortRevenue(filter),
    loadReportResorts(),
  ]);

  return (
    <main className="flex flex-1 flex-col gap-8 p-4 sm:p-6">
      {/* Revenue reports */}
      <section aria-label="Revenue reports" className="grid gap-4">
        <header className="grid gap-1 border-b pb-4">
          <h1 className="text-xl font-semibold">Reports &amp; Resorts</h1>
          <p className="text-sm text-muted-foreground">
            Revenue by resort this period, and managing the resort list.
          </p>
        </header>

        <div className="grid gap-4 sm:grid-cols-4">
          {[
            {
              label: "Total revenue",
              value: summary.ok ? formatPaise(summary.data.expectedPaise) : "—",
            },
            {
              label: "Total resorts",
              value: summary.ok ? String(summary.data.totalResorts) : "—",
            },
            {
              label: "Total bills",
              value: summary.ok ? String(summary.data.totalBookings) : "—",
            },
            {
              label: "Total collections",
              value: summary.ok
                ? formatPaise(summary.data.totalCollectionPaise)
                : "—",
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
        </div>

        {!byResort.ok || byResort.data.length === 0 ? (
          <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">
            No revenue to compare yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-left">
              <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Resort name
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Number of bookings
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Total revenue
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {byResort.data.map((r) => {
                  const max = Math.max(
                    ...byResort.data.map((x) => x.expectedPaise),
                    1,
                  );
                  const pct = Math.round((r.expectedPaise / max) * 100);
                  return (
                    <tr key={r.resortId}>
                      <td className="px-4 py-2 text-sm">
                        <div>{r.name}</div>
                        <div className="mt-1 h-1.5 w-40 rounded-full bg-muted">
                          <div
                            className="h-1.5 rounded-full bg-primary"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-2 text-right text-sm tabular-nums">
                        {r.bookings}
                      </td>
                      <td className="px-4 py-2 text-right text-sm tabular-nums">
                        {formatPaise(r.expectedPaise)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Resort management */}
      <section aria-label="Resort management" className="grid gap-4">
        <div className="flex items-center justify-between gap-4 border-b pb-4">
          <h2 className="text-lg font-semibold">Resorts</h2>
        </div>

        <Fold title="Add a resort" hint="New resort code, name, location">
          <ResortForm />
        </Fold>

        <SearchList
          placeholder="Search resorts"
          rows={resorts.map((r) => ({
            id: r.id,
            label: r.name,
            hint: [r.code, r.location].filter(Boolean).join(" "),
            active: r.is_active,
            node: (
              <Fold
                title={r.name}
                hint={`${r.code}${r.location ? " · " + r.location : ""}${r.is_active ? "" : " · deactivated"}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">Code {r.code}</Badge>
                  <Badge variant={r.is_active ? "outline" : "destructive"}>
                    {r.is_active ? "Active" : "Deactivated"}
                  </Badge>
                  {r.logo_path ? (
                    <Badge variant="secondary">Has a logo</Badge>
                  ) : null}
                </div>
                <ResortForm resort={r} codeLocked={locked.has(r.id)} />
                <LogoUploader resortId={r.id} />
                {/* "Delete" is replaced by Deactivate: every real record can be switched off, never hard-deleted. */}
                <ResortSwitch id={r.id} active={r.is_active} />
              </Fold>
            ),
          }))}
        />
      </section>
    </main>
  );
}
