"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MoneyBookingInfo } from "@/components/app/payments/money-form";
import {
  ProofUploader,
  type UploadedFile,
} from "@/components/app/payments/proof-uploader";
import { addMoneyAction } from "@/lib/payments/actions";
import {
  MAX_SPLIT_PARTS,
  METHODS,
  METHOD_LABELS,
  emptyMoneyForm,
  emptySplitPart,
  needsProvider,
  proofLabel,
  referenceLabel,
  splitTotal,
  validateSplit,
  warningText,
  type FormErrors,
  type Method,
  type ProviderChoice,
  type SplitPart,
} from "@/lib/payments/form";
import { paiseText } from "@/lib/bookings/form";
import { formatPaise } from "@/lib/money";

const field = "min-h-11";
const select =
  "min-h-11 rounded-lg border bg-background px-2 text-base sm:text-sm";
const Err = ({ text }: { text?: string }) =>
  text ? (
    <p role="alert" className="text-sm text-destructive">
      {text}
    </p>
  ) : null;

interface Row extends SplitPart {
  /** the save key: pressing Save again can never record this part twice */
  key: string;
  files: UploadedFile[];
  uploading: boolean;
  saved: boolean;
}

const newRow = (method: Method | ""): Row => ({
  ...emptySplitPart(method),
  key: crypto.randomUUID(),
  files: [],
  uploading: false,
  saved: false,
});

/**
 * One visit, several methods: for example 4,000 in cash and 4,000 by UPI against 8,000 pending. Each part is saved as an
 * ordinary payment, so every rule (proof for UPI/card, app choice, history) applies to it unchanged. All parts are checked
 * before the first is saved; if one is still refused, the saved ones are locked and Save retries only the rest.
 */
export function SplitPaymentForm({
  booking,
  providers,
  today,
  onSingle,
}: {
  booking: MoneyBookingInfo;
  providers: ProviderChoice[];
  today: string;
  onSingle: () => void;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() => [
    newRow("cash"),
    newRow("upi"),
  ]);
  const [date, setDate] = useState(today);
  const [errors, setErrors] = useState<Record<string, FormErrors>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  const set = (key: string, patch: Partial<Row>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const total = splitTotal(rows);
  const left = booking.pendingPaise - total;
  const anySaved = rows.some((r) => r.saved);
  const uploading = rows.some((r) => r.uploading);
  const bookingHref = `/bookings/${booking.id}?tab=payments`;
  const shared = { ...emptyMoneyForm(booking.id, today), date };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const todo = rows.filter((r) => !r.saved);
    const found = validateSplit(
      todo.map((r) => ({
        amount: r.amount,
        method: r.method,
        providerId: r.providerId,
        providerOther: r.providerOther,
        reference: r.reference,
        files: r.files.length,
      })),
      shared,
      { today, providers },
    );
    setErrors(Object.fromEntries(todo.map((r, i) => [r.key, found[i]])));
    if (found.some((f) => Object.keys(f).length > 0)) {
      setMessage("Please check the highlighted fields. Nothing was saved yet.");
      return;
    }
    setPending(true);
    const seen = new Set(warnings);
    for (const r of todo) {
      const res = await addMoneyAction({
        kind: "payment",
        values: {
          ...shared,
          amount: r.amount,
          method: r.method,
          providerId: r.providerId,
          providerOther: r.providerOther,
          reference: r.reference,
        },
        files: r.files.map(({ key, ...f }) => (void key, f)),
        idempotencyKey: r.key,
      }).catch(() => ({
        ok: false as const,
        message: "The connection was lost.",
        errors: undefined,
      }));
      if (!res.ok) {
        if (res.errors) setErrors({ [r.key]: res.errors });
        setMessage(
          `The ${METHOD_LABELS[r.method as Method]} part was not saved: ${res.message} Parts marked Saved are recorded; press Save again for the rest.`,
        );
        setWarnings([...seen]);
        setPending(false);
        return;
      }
      res.warnings.forEach((w) => seen.add(w));
      set(r.key, { saved: true });
    }
    if (seen.size === 0) {
      router.push(bookingHref);
      return;
    }
    setWarnings([...seen]);
    setDone(true);
    setPending(false);
  }

  if (done)
    return (
      <section className="grid max-w-2xl gap-3 rounded-xl border bg-card p-4">
        <p role="status" className="font-semibold">
          All parts saved ({formatPaise(total)}).
        </p>
        <ul className="grid gap-1 text-sm">
          {warnings.map((w) => (
            <li key={w}>{warningText(w)}</li>
          ))}
        </ul>
        <Link href={bookingHref} className="underline underline-offset-4">
          Open the bill
        </Link>
      </section>
    );

  return (
    <form
      onSubmit={submit}
      className="grid max-w-2xl gap-4"
      noValidate
      aria-label="Split payment"
    >
      <section
        className="grid gap-1 rounded-xl border bg-card p-4"
        aria-label="Booking"
      >
        <p className="font-semibold">{booking.code}</p>
        <p className="text-sm text-muted-foreground">
          {booking.guestName}
          {booking.resortName ? ` · ${booking.resortName}` : ""}
        </p>
        <p className="text-sm">
          Pending Amount {formatPaise(booking.pendingPaise)}
        </p>
      </section>

      {message ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 bg-rejected-soft px-3 py-2 text-sm font-medium"
        >
          {message}
        </p>
      ) : null}

      <div className="grid gap-1 sm:max-w-72">
        <Label htmlFor="split-date">Payment date</Label>
        <Input
          id="split-date"
          type="date"
          value={date}
          max={today}
          disabled={anySaved}
          onChange={(e) => setDate(e.target.value)}
          className={field}
        />
        <Err text={Object.values(errors).find((x) => x.date)?.date} />
      </div>

      {rows.map((r, i) => {
        const e = errors[r.key] ?? {};
        const id = (name: string) => `${name}-${r.key}`;
        const apps = providers.filter((p) => p.method === r.method && p.active);
        const other =
          apps.find((p) => String(p.id) === r.providerId)?.name === "Other";
        return (
          <fieldset
            key={r.key}
            disabled={r.saved || pending}
            className="grid gap-3 rounded-xl border p-3"
          >
            <legend className="px-1 text-sm font-semibold">
              Part {i + 1}
              {r.saved ? " — Saved" : ""}
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1">
                <Label htmlFor={id("method")}>Method</Label>
                <select
                  id={id("method")}
                  value={r.method}
                  className={select}
                  onChange={(x) =>
                    set(r.key, {
                      method: x.target.value as Method | "",
                      providerId: "",
                      providerOther: "",
                    })
                  }
                >
                  <option value="">Choose…</option>
                  {METHODS.map((m) => (
                    <option key={m} value={m}>
                      {METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
                <Err text={e.method} />
              </div>
              <div className="grid gap-1">
                <Label htmlFor={id("amount")}>Amount (₹)</Label>
                <Input
                  id={id("amount")}
                  inputMode="decimal"
                  value={r.amount}
                  className={field}
                  aria-invalid={e.amount ? true : undefined}
                  onChange={(x) => set(r.key, { amount: x.target.value })}
                />
                {!r.saved && r.amount.trim() === "" && left > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="justify-self-start"
                    onClick={() => set(r.key, { amount: paiseText(left) })}
                  >
                    Fill remaining {formatPaise(left)}
                  </Button>
                ) : null}
                <Err text={e.amount} />
              </div>
              {needsProvider(r.method) ? (
                <div className="grid gap-1">
                  <Label htmlFor={id("app")}>
                    {r.method === "upi" ? "Payment app" : "Card type"}
                  </Label>
                  <select
                    id={id("app")}
                    value={r.providerId}
                    className={select}
                    onChange={(x) =>
                      set(r.key, {
                        providerId: x.target.value,
                        providerOther: "",
                      })
                    }
                  >
                    <option value="">Choose…</option>
                    {apps.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <Err text={e.providerId} />
                  {other ? (
                    <>
                      <Label htmlFor={id("other")}>Name of the app</Label>
                      <Input
                        id={id("other")}
                        value={r.providerOther}
                        maxLength={60}
                        className={field}
                        onChange={(x) =>
                          set(r.key, { providerOther: x.target.value })
                        }
                      />
                      <Err text={e.providerOther} />
                    </>
                  ) : null}
                </div>
              ) : null}
              <div className="grid gap-1">
                <Label htmlFor={id("ref")}>{referenceLabel(r.method)}</Label>
                <Input
                  id={id("ref")}
                  value={r.reference}
                  maxLength={100}
                  className={field}
                  onChange={(x) => set(r.key, { reference: x.target.value })}
                />
                <Err text={e.reference} />
              </div>
            </div>
            {!r.saved ? (
              <ProofUploader
                id={id("proof")}
                kind="payment"
                bookingId={booking.id}
                label={proofLabel(r.method)}
                files={r.files}
                onChange={(files, uploading) =>
                  set(r.key, { files, uploading })
                }
                error={e.files}
              />
            ) : null}
            {!r.saved && rows.length > 2 ? (
              <Button
                type="button"
                variant="outline"
                className="justify-self-start"
                onClick={() =>
                  setRows((all) => all.filter((x) => x.key !== r.key))
                }
              >
                Remove part {i + 1}
              </Button>
            ) : null}
          </fieldset>
        );
      })}

      {rows.length < MAX_SPLIT_PARTS ? (
        <Button
          type="button"
          variant="outline"
          className="justify-self-start"
          disabled={pending}
          onClick={() => setRows((all) => [...all, newRow("")])}
        >
          + Add another part
        </Button>
      ) : null}

      <p className="text-sm font-medium" aria-live="polite">
        Total of parts {formatPaise(total)} ·{" "}
        {left >= 0
          ? `Still pending after this ${formatPaise(left)}`
          : `${formatPaise(-left)} more than the pending amount`}
      </p>

      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          className="min-h-12 px-6 text-base"
          disabled={pending || uploading}
        >
          {pending
            ? "Saving…"
            : uploading
              ? "Uploading…"
              : "Save split payment"}
        </Button>
        {anySaved ? (
          <Link href={bookingHref} className="self-center underline">
            Open the bill
          </Link>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="min-h-12 px-6 text-base"
            disabled={pending || uploading}
            onClick={onSingle}
          >
            Single payment instead
          </Button>
        )}
      </div>
    </form>
  );
}
