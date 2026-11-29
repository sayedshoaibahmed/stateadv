"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OptionPicker } from "@/components/app/option-picker";
import {
  createBillAction,
  quickAddCoEntryAction,
} from "@/lib/bookings/actions";
import {
  checkoutFromLines,
  emptyBillForm,
  emptyBillLine,
  previewLinesAmounts,
  rupees,
  validateBill,
  type BillFormErrors,
  type BillFormValues,
  type BillLine,
} from "@/lib/bookings/form";
import { formatDisplayDate } from "@/lib/dates";
import { formatPaise } from "@/lib/money";
import type { FormOptions } from "@/lib/bookings/data";
import { cn } from "@/lib/utils";

const input = "h-9 w-full";
const label = "text-xs font-medium text-muted-foreground";

/**
 * Billing — a bill that can span several resorts, laid out to fit one screen with no page scroll:
 * customer details and the resort-lines table sit in the left column, the live total and actions in
 * a fixed right column; only the lines table itself scrolls if it grows past a few rows. Each line
 * has its own resort, tariff and headcount; the check-out date is never typed, it is the check-in
 * date plus the sum of every line's number of days, which itself defaults to 1 but stays editable
 * (UI spec: Resort Manager billing redesign, 2026-11-29 / follow-up).
 */
export function NewBillForm({
  options,
  initialGuest,
  initialCheckIn,
  initialResortId,
}: {
  options: FormOptions;
  initialGuest?: { id: string; name: string; mobile: string } | null;
  /** from the calendar's "Add booking for this date" link */
  initialCheckIn?: string;
  /** from the calendar's "Add booking for this date" link: pre-selects the first line's resort */
  initialResortId?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [idemKey, setIdemKey] = useState(() => crypto.randomUUID());
  const [v, setV] = useState<BillFormValues>(() => {
    const f = emptyBillForm();
    if (initialGuest) {
      f.guestId = initialGuest.id;
      f.guestName = initialGuest.name;
      f.guestMobile = initialGuest.mobile;
    }
    if (initialCheckIn) f.checkInDate = initialCheckIn;
    if (initialResortId) f.lines[0].resortId = initialResortId;
    return f;
  });
  const [categories, setCategories] = useState(options.categories);
  const [showDescription, setShowDescription] = useState(false);
  const [showOpenBill, setShowOpenBill] = useState(false);
  const [openBillQuery, setOpenBillQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [addMessage, setAddMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<BillFormErrors>({});
  const [message, setMessage] = useState<string | null>(null);

  const set = (patch: Partial<BillFormValues>) =>
    setV((x) => ({ ...x, ...patch }));
  const setLine = (i: number, patch: Partial<BillLine>) =>
    setV((x) => ({
      ...x,
      lines: x.lines.map((l, idx) => (idx === i ? { ...l, ...patch } : l)),
    }));
  const addLine = () =>
    setV((x) => ({ ...x, lines: [...x.lines, emptyBillLine()] }));
  const removeLine = (i: number) =>
    setV((x) => ({
      ...x,
      lines:
        x.lines.length > 2 ? x.lines.filter((_, idx) => idx !== i) : x.lines,
    }));

  const preview = useMemo(() => previewLinesAmounts(v.lines), [v.lines]);
  const checkoutDate = checkoutFromLines(v.checkInDate, v.lines);
  const totalPaise = preview.ok ? preview.basePaise : 0;
  const advance = rupees(v.advance, 0);
  const advancePaise = "error" in advance ? 0 : advance.paise;
  const balancePaise = Math.max(0, totalPaise - advancePaise);

  const category =
    categories.find((c) => String(c.id) === v.coCategoryId) ?? null;
  const activeCategories = categories.filter(
    (c) => c.active || String(c.id) === v.coCategoryId,
  );
  const pickerOptions = (category?.entries ?? []).map((x) => ({
    id: x.id,
    label: x.name,
    active: x.active,
    hint: x.mobile ?? undefined,
  }));

  function chooseCategory(id: string) {
    set({ coCategoryId: id, coEntryId: null, coName: "" });
    setAdding(false);
  }

  async function addEntry() {
    if (!category) return;
    setAddMessage(null);
    const r = await quickAddCoEntryAction(category.id, newName, "");
    if (!r.ok) {
      setAddMessage(r.message);
      return;
    }
    setCategories((cs) =>
      cs.map((c) =>
        c.id === category.id
          ? {
              ...c,
              entries: [
                ...c.entries,
                { id: r.id, name: r.name, mobile: null, active: true },
              ],
            }
          : c,
      ),
    );
    set({ coEntryId: r.id });
    setAdding(false);
    setNewName("");
  }

  function save(recordAdvance: boolean) {
    setMessage(null);
    const errs = validateBill(v);
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      setMessage("Please check the highlighted fields.");
      return;
    }
    startTransition(async () => {
      const res = await createBillAction({
        values: recordAdvance ? v : { ...v, advance: "0" },
        recordAdvance,
        idempotencyKey: idemKey,
      });
      if (!res.ok) {
        setMessage(res.message);
        if (res.errors) setErrors(res.errors as BillFormErrors);
        setIdemKey(crypto.randomUUID());
        return;
      }
      router.push(`/bookings/${(res as { id: string }).id}?saved=1`);
    });
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-2">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">Billing</h1>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setShowOpenBill((s) => !s)}
        >
          {showOpenBill ? "New bill" : "Open an existing bill"}
        </Button>
      </header>

      {showOpenBill ? (
        <section
          aria-label="Find an existing bill"
          className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 p-2"
        >
          <Input
            aria-label="Bill number, customer name, or mobile number"
            className="h-9 max-w-xs"
            value={openBillQuery}
            onChange={(e) => setOpenBillQuery(e.target.value)}
            placeholder="Bill no., customer name, or mobile..."
          />
          <Link
            href={`/bookings?q=${encodeURIComponent(openBillQuery)}`}
            className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted"
          >
            Search in Monthly Bills
          </Link>
          <span className="text-xs text-muted-foreground">
            A confirmed bill&apos;s amounts are locked; open it from Monthly
            Bills to collect a payment.
          </span>
        </section>
      ) : null}

      {message ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-rejected-soft px-3 py-1.5 text-sm font-medium"
        >
          {message}
        </p>
      ) : null}

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[1fr_280px]">
        {/* Left: customer details + resort lines */}
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1">
          <section
            aria-label="Customer details"
            className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-md border p-3 sm:grid-cols-4"
          >
            <div className="grid gap-1">
              <Label htmlFor="guestName" className={label}>
                Customer name
              </Label>
              <Input
                id="guestName"
                className={input}
                value={v.guestName}
                onChange={(e) => set({ guestName: e.target.value })}
                aria-invalid={errors.guestName ? true : undefined}
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="guestMobile" className={label}>
                Mobile number
              </Label>
              <Input
                id="guestMobile"
                inputMode="tel"
                className={input}
                value={v.guestMobile}
                onChange={(e) => set({ guestMobile: e.target.value })}
                aria-invalid={errors.guestMobile ? true : undefined}
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="checkInDate" className={label}>
                Check-in date
              </Label>
              <Input
                id="checkInDate"
                type="date"
                className={input}
                value={v.checkInDate}
                onChange={(e) => set({ checkInDate: e.target.value })}
                aria-invalid={errors.checkInDate ? true : undefined}
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="checkOutDate" className={label}>
                Check-out date
              </Label>
              <Input
                id="checkOutDate"
                className={cn(input, "bg-muted")}
                readOnly
                value={checkoutDate ? formatDisplayDate(checkoutDate) : "—"}
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="coCategoryId" className={label}>
                Care Of
              </Label>
              <select
                id="coCategoryId"
                className={cn(
                  input,
                  "rounded-md border bg-transparent px-2 text-sm",
                )}
                value={v.coCategoryId}
                onChange={(e) => chooseCategory(e.target.value)}
                aria-invalid={errors.coCategoryId ? true : undefined}
              >
                <option value="">Select</option>
                {activeCategories.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            {category?.nameMode === "listed" ? (
              <div className="col-span-2 grid gap-1 sm:col-span-1">
                <OptionPicker
                  key={category.id}
                  name="coEntryId"
                  label={`${category.name} name`}
                  options={pickerOptions}
                  value={v.coEntryId}
                  onChange={(id) => set({ coEntryId: id ? String(id) : null })}
                  placeholder="Type to search"
                />
              </div>
            ) : null}
            {category?.nameMode === "listed" ? (
              <div className="col-span-2 flex flex-wrap items-end gap-2 sm:col-span-1">
                {!adding ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAdding(true)}
                  >
                    + Add new {category.name.toLowerCase()}
                  </Button>
                ) : (
                  <div className="flex w-full flex-wrap items-end gap-2">
                    <Input
                      aria-label={`New ${category.name.toLowerCase()} name`}
                      value={newName}
                      maxLength={120}
                      className="h-9 max-w-40"
                      onChange={(e) => setNewName(e.target.value)}
                    />
                    <Button type="button" size="sm" onClick={addEntry}>
                      Add
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setAdding(false)}
                    >
                      Cancel
                    </Button>
                    {addMessage ? (
                      <p role="alert" className="text-xs text-destructive">
                        {addMessage}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}
            {category?.nameMode === "typed" ? (
              <div className="col-span-2 grid gap-1 sm:col-span-1">
                <Label htmlFor="coName" className={label}>
                  Name
                </Label>
                <Input
                  id="coName"
                  className={input}
                  value={v.coName}
                  maxLength={120}
                  onChange={(e) => set({ coName: e.target.value })}
                />
              </div>
            ) : null}
            <div className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-4">
              {!showDescription ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-muted-foreground"
                  onClick={() => setShowDescription(true)}
                >
                  + Additional description
                </Button>
              ) : (
                <>
                  <Label htmlFor="description" className={cn(label, "shrink-0")}>
                    Additional description
                  </Label>
                  <Input
                    id="description"
                    className="h-8 flex-1"
                    value={v.description}
                    onChange={(e) => set({ description: e.target.value })}
                  />
                </>
              )}
            </div>
          </section>

          <section
            aria-label="Stay and tariff charges"
            className="flex min-h-0 flex-1 flex-col gap-1"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Stay &amp; tariff</h2>
              {errors.linesTotal ? (
                <p role="alert" className="text-xs text-destructive">
                  {errors.linesTotal}
                </p>
              ) : null}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto rounded-md border">
              <table className="w-full text-left">
                <thead className="sticky top-0 border-b bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-2 py-1.5 font-medium">Tariff</th>
                    <th className="px-2 py-1.5 font-medium">Resort</th>
                    <th className="px-2 py-1.5 font-medium">People</th>
                    <th className="px-2 py-1.5 font-medium">Days</th>
                    <th className="px-2 py-1.5 text-right font-medium">
                      Total
                    </th>
                    <th className="px-2 py-1.5">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {v.lines.map((l, i) => (
                    <tr key={i}>
                      <td className="px-2 py-1">
                        <div className="flex items-center gap-1.5">
                          {i === v.lines.length - 1 ? (
                            <button
                              type="button"
                              aria-label="Add another resort line"
                              className="flex size-6 shrink-0 items-center justify-center rounded-full border text-primary hover:bg-accent"
                              onClick={addLine}
                            >
                              +
                            </button>
                          ) : (
                            <span className="size-6 shrink-0" aria-hidden="true" />
                          )}
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            className="h-8 w-24"
                            value={l.tariff}
                            onChange={(e) =>
                              setLine(i, { tariff: e.target.value })
                            }
                            aria-invalid={errors.lines?.[i] ? true : undefined}
                          />
                        </div>
                      </td>
                      <td className="px-2 py-1">
                        <select
                          className="h-8 w-full rounded-md border bg-transparent px-2 text-sm"
                          value={l.resortId}
                          onChange={(e) =>
                            setLine(i, { resortId: e.target.value })
                          }
                        >
                          <option value="">Select resort</option>
                          {options.resorts
                            .filter((r) => r.active || r.id === l.resortId)
                            .map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}
                              </option>
                            ))}
                        </select>
                      </td>
                      <td className="px-2 py-1">
                        <Input
                          type="number"
                          min={1}
                          className="h-8 w-16"
                          value={l.pax}
                          onChange={(e) =>
                            setLine(i, { pax: e.target.value })
                          }
                        />
                      </td>
                      <td className="px-2 py-1">
                        <Input
                          type="number"
                          min={1}
                          className="h-8 w-16"
                          value={l.nights}
                          onChange={(e) =>
                            setLine(i, { nights: e.target.value })
                          }
                        />
                      </td>
                      <td className="px-2 py-1 text-right tabular-nums">
                        {preview.ok
                          ? formatPaise(preview.lineAmounts[i] ?? 0)
                          : "—"}
                      </td>
                      <td className="px-2 py-1 text-center">
                        {v.lines.length > 2 ? (
                          <button
                            type="button"
                            aria-label={`Remove line ${i + 1}`}
                            className="text-muted-foreground hover:text-destructive"
                            onClick={() => removeLine(i)}
                          >
                            ✕
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Right: live total and actions, always in view */}
        <div className="flex min-h-0 flex-col gap-2">
          <section
            aria-label="Payment summary"
            className="grid gap-2 rounded-md border p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">Total</span>
              <span className="text-base font-semibold tabular-nums">
                {formatPaise(totalPaise)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="advance" className={label}>
                Advance
              </Label>
              <Input
                id="advance"
                type="number"
                min={0}
                step="0.01"
                className="h-8 w-28 text-right"
                value={v.advance}
                onChange={(e) => set({ advance: e.target.value })}
                aria-invalid={errors.advance ? true : undefined}
              />
            </div>
            {errors.advance ? (
              <p role="alert" className="text-xs text-destructive">
                {errors.advance}
              </p>
            ) : null}
            <div className="flex items-center justify-between gap-2 border-t pt-2">
              <span className="text-sm font-semibold">Balance</span>
              <span className="text-base font-semibold tabular-nums">
                {formatPaise(balancePaise)}
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label="Payment method"
              className="flex gap-1 border-t pt-2"
            >
              {(["cash", "upi", "card"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={v.method === m}
                  className={cn(
                    "h-8 flex-1 rounded-md border text-xs font-medium capitalize",
                    v.method === m
                      ? "border-primary bg-accent"
                      : "hover:bg-muted",
                  )}
                  onClick={() => set({ method: m })}
                >
                  {m}
                </button>
              ))}
            </div>
          </section>

          <div className="mt-auto grid gap-2 border-t pt-2">
            <Button
              type="button"
              disabled={pending}
              onClick={() => save(true)}
            >
              {pending ? "Saving…" : "Save Bill"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => save(false)}
            >
              Save as Open Bill
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
