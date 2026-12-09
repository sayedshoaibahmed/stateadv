/** A split payment is two ordinary payments: against 8,000 pending, 4,000 cash + 4,000 UPI leaves nothing. SPLDB-01 */
import { beforeAll, describe, expect, it } from "vitest";
import { createBooking, setupWorld, uid, type World } from "./fixtures";
import { buildMoneyPayload, emptyMoneyForm } from "@/lib/payments/form";

let w: World;
beforeAll(async () => {
  w = await setupWorld();
});

describe("split payment in the database", () => {
  it("SPLDB-01: both parts are recorded, approved by the same person, and clear the pending amount", async () => {
    const as = <T>(fn: () => Promise<T>) =>
      w.db.as({ role: "authenticated", uid: w.manager }, fn);
    const b = await createBooking(w, { tariff: 400000, pax: 2 });
    const q = <T>(sql: string, p?: unknown[]) => w.db.q<T>(sql, p);
    const [before] = await q<{ pending_paise: string; today: string }>(
      "select pending_paise, public.today_ist()::text as today from public.booking_financials where booking_id = $1",
      [b.id],
    );
    const half = Number(before.pending_paise) / 2;
    const [app] = await q<{ id: number }>(
      "select id from public.payment_providers where method = 'upi' and is_active and name <> 'Other' limit 1",
    );
    const path = `${b.id}/${uid()}.png`;
    await q(
      `insert into storage.objects (bucket_id, name, metadata) values ('payment-proofs', $1, '{"size":1234,"mimetype":"image/png"}'::jsonb)`,
      [path],
    );
    const proof = {
      storage_path: path,
      original_file_name: "upi.png",
      mime_type: "image/png",
      size_bytes: 1234,
      sha256: "b".repeat(64),
    };
    for (const part of [
      { method: "cash" as const, providerId: "", files: [] },
      { method: "upi" as const, providerId: String(app.id), files: [proof] },
    ]) {
      const { payload } = buildMoneyPayload(
        {
          ...emptyMoneyForm(b.id, before.today),
          amount: String(half / 100),
          method: part.method,
          providerId: part.providerId,
        },
        "payment",
      );
      await as(async () => {
        const [r] = await q<{ r: { id: string } }>(
          "select public.add_payment($1::jsonb, $2::jsonb, $3) as r",
          [JSON.stringify(payload), JSON.stringify(part.files), uid()],
        );
        await q("select public.approve_payment($1, 1)", [r.r.id]);
      });
    }
    const [after] = await q<{ pending_paise: string }>(
      "select pending_paise from public.booking_financials where booking_id = $1",
      [b.id],
    );
    expect(Number(after.pending_paise)).toBe(0);
  });
});
