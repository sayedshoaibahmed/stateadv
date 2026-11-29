import type { Metadata } from "next";
import { RefundsView } from "@/components/app/billing/refunds-view";
import { requireUser } from "@/lib/auth/session";
import { loadMoneyList } from "@/lib/payments/data";
import type { MoneyFilter } from "@/lib/payments/list";

export const metadata: Metadata = { title: "Refunds" };

const REFUNDS_FILTER: MoneyFilter = {
  kind: "refund",
  q: "",
  status: null,
  method: null,
  provider: null,
  resort: null,
  booking: null,
  dateType: "entry",
  from: null,
  to: null,
  recordedBy: null,
  selfApproved: false,
  oldestFirst: false,
  page: 1,
  size: 50,
  problem: null,
};

export default async function RefundsPage() {
  await requireUser();
  const list = await loadMoneyList(REFUNDS_FILTER);
  return <RefundsView rows={list.ok ? list.data.rows : []} />;
}
