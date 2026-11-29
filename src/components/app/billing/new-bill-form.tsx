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

const field = "min-h-11 w-full";

/**
 * Billing — a bill that can span several resorts. Each line in "Stay & tariff" has its own resort,
 * tariff and headcount; the check-out date is never typed, it is the check-in date plus the sum of
 * every line's number of days (UI spec: Resort Manager billing redesign, 2026-11-29).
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

  function chooseCategory(id: number) {
    set({ coCategoryId: String(id), coEntryId: null, coName: "" });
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
    <div className="grid gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <h1 className="text-xl font-semibold">Billing</h1>
        <Button
          type="button"
          variant="outline"
          className={cn(field, "w-auto")}
          onClick={() => setShowOpenBill((s) => !s)}
        >
          {showOpenBill ? "New bill" : "Open an existing bill"}
        </Button>
      </header>

      {showOpenBill ? (
        <section
          aria-label="Find an existing bill"
          className="grid gap-3 rounded-lg border bg-muted/30 p-4"
        >
          <Label htmlFor="openBillSearch">
            Bill number, customer name, or mobile number
          </Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="openBillSearch"
              className={cn(field, "max-w-sm")}
              value={openBillQuery}
              onChange={(e) => setOpenBillQuery(e.target.value)}
              placeholder="Search..."
            />
            <Link
              href={`/bookings?q=${encodeURIComponent(openBillQuery)}`}
              className={cn(
                field,
                "inline-flex w-auto items-center justify-center rounded-md border px-4 text-sm font-medium hover:bg-muted",
              )}
            >
              Search in Monthly Bills
            </Link>
          </div>
          <p className="text-sm text-muted-foreground">
            A saved bill&apos;s amounts are locked once it is confirmed; open
            it from Monthly Bills to collect a payment or view it.
          </p>
        </section>
      ) : null}

      {message ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 bg-rejected-soft px-3 py-2 text-sm font-medium"
        >
          {message}
        </p>
      ) : null}

      {/* Customer details */}
      <section
        aria-label="Customer details"
        className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2"
      >
        <div className="grid gap-3">
          <div className="grid gap-1">
            <Label htmlFor="guestName">Customer name</Label>
            <Input
              id="guestName"
              className={field}
              value={v.guestName}
              onChange={(e) => set({ guestName: e.target.value })}
              aria-invalid={errors.guestName ? true : undefined}
            />
            {errors.guestName ? (
              <p role="alert" className="text-sm text-destructive">
                {errors.guestName}
              </p>
            ) : null}
          </div>
          <div className="grid gap-1">
            <Label htmlFor="guestMobile">Mobile number</Label>
            <Input
              id="guestMobile"
              inputMode="tel"
              className={field}
              value={v.guestMobile}
              onChange={(e) => set({ guestMobile: e.target.value })}
              aria-invalid={errors.guestMobile ? true : undefined}
            />
            {errors.guestMobile ? (
              <p role="alert" className="text-sm text-destructive">
                {errors.guestMobile}
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid gap-3">
          <div className="grid gap-1">
            <Label htmlFor="checkInDate">Check-in date</Label>
            <Input
              id="checkInDate"
              type="date"
              className={field}
              value={v.checkInDate}
              onChange={(e) => set({ checkInDate: e.target.value })}
              aria-invalid={errors.checkInDate ? true : undefined}
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="checkOutDate">Check-out date</Label>
            <Input
              id="checkOutDate"
              className={cn(field, "bg-muted")}
              readOnly
              value={
                checkoutDate ? formatDisplayDate(checkoutDate) : "Add a day count below"
              }
            />
          </div>
          <div
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
            role="group"
            aria-label="Care Of"
          >
            {activeCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={String(c.id) === v.coCategoryId}
                className={cn(
                  field,
                  "rounded-md border px-3 text-sm font-medium",
                  String(c.id) === v.coCategoryId
                    ? "border-primary bg-accent"
                    : "hover:bg-muted",
                )}
                onClick={() => chooseCategory(c.id)}
              >
                {c.name}
              </button>
            ))}
          </div>
          {errors.coCategoryId ? (
            <p role="alert" className="text-sm text-destructive">
              {errors.coCategoryId}
            </p>
          ) : null}
          {category?.nameMode === "listed" ? (
            <div className="grid gap-2">
              <OptionPicker
                key={category.id}
                name="coEntryId"
                label={`${category.name} name`}
                options={pickerOptions}
                value={v.coEntryId}
                onChange={(id) => set({ coEntryId: id ? String(id) : null })}
                placeholder="Type to search"
              />
              {!adding ? (
                <Button
                  type="button"
                  variant="outline"
                  className={cn(field, "w-auto justify-self-start")}
                  onClick={() => setAdding(true)}
                >
                  + Add a new {category.name.toLowerCase()}
                </Button>
              ) : (
                <div className="grid gap-2 rounded-lg border p-3">
                  <Label htmlFor="newCoName">
                    New {category.name.toLowerCase()} name
                  </Label>
                  <Input
                    id="newCoName"
                    value={newName}
                    maxLength={120}
                    className={field}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                  {addMessage ? (
                    <p role="alert" className="text-sm text-destructive">
                      {addMessage}
                    </p>
                  ) : null}
                  <div className="flex gap-2">
                    <Button type="button" className={field} onClick={addEntry}>
                      Add
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className={field}
                      onClick={() => setAdding(false)}
                    >
                      Not now
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : null}
          {category?.nameMode === "typed" ? (
            <div className="grid gap-1">
              <Label htmlFor="coName">Name</Label>
              <Input
                id="coName"
                className={field}
                value={v.coName}
                maxLength={120}
                onChange={(e) => set({ coName: e.target.value })}
              />
            </div>
          ) : null}
          {!showDescription ? (
            <Button
              type="button"
              variant="ghost"
              className="w-auto justify-self-start text-sm text-muted-foreground"
              onClick={() => setShowDescription(true)}
            >
              + Additional description
            </Button>
          ) : (
            <div className="grid gap-1">
              <Label htmlFor="description">Additional description</Label>
              <Input
                id="description"
                className={field}
                value={v.description}
                onChange={(e) => set({ description: e.target.value })}
              />
            </div>
          )}
        </div>
      </section>

      {/* Stay & tariff */}
      <section aria-label="Stay and tariff charges" className="grid gap-2">
        <h2 className="text-lg font-semibold">Stay &amp; tariff</h2>
        {errors.linesTotal ? (
          <p role="alert" className="text-sm text-destructive">
            {errors.linesTotal}
          </p>
        ) : null}
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-left">
            <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Tariff</th>
                <th className="px-3 py-2 font-medium">Resort</th>
                <th className="px-3 py-2 font-medium">People</th>
                <th className="px-3 py-2 font-medium">Days</th>
                <th className="px-3 py-2 text-right font-medium">Total</th>
                <th className="px-3 py-2">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {v.lines.map((l, i) => (
                <tr key={i}>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      {i === v.lines.length - 1 ? (
                        <button
                          type="button"
                          aria-label="Add another resort line"
                          className="flex size-7 shrink-0 items-center justify-center rounded-full border text-primary hover:bg-accent"
                          onClick={addLine}
                        >
                          +
                        </button>
                      ) : (
                        <span className="size-7 shrink-0" aria-hidden="true" />
                      )}
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        className="min-h-9 w-28"
                        value={l.tariff}
                        onChange={(e) =>
                          setLine(i, { tariff: e.target.value })
                        }
                        aria-invalid={
                          errors.lines?.[i] ? true : undefined
                        }
                      />
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <select
                      className="min-h-9 w-full rounded-md border bg-transparent px-2 text-sm"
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
                  <td className="px-3 py-2">
                    <Input
                      type="number"
                      min={1}
                      className="min-h-9 w-20"
                      value={l.pax}
                      onChange={(e) => setLine(i, { pax: e.target.value })}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <Input
                      type="number"
                      min={1}
                      className="min-h-9 w-20"
                      value={l.nights}
                      onChange={(e) =>
                        setLine(i, { nights: e.target.value })
                      }
                    />
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {preview.ok ? formatPaise(preview.lineAmounts[i] ?? 0) : "—"}
                  </td>
                  <td className="px-3 py-2 text-center">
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

      {/* Payment summary */}
      <section
        aria-label="Payment summary"
        className="grid gap-3 rounded-lg border p-4 sm:max-w-sm sm:justify-self-end"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground">Total</span>
          <span className="text-lg font-semibold tabular-nums">
            {formatPaise(totalPaise)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="advance" className="text-sm text-muted-foreground">
            Advance
          </Label>
          <Input
            id="advance"
            type="number"
            min={0}
            step="0.01"
            className="min-h-9 w-32 text-right"
            value={v.advance}
            onChange={(e) => set({ advance: e.target.value })}
            aria-invalid={errors.advance ? true : undefined}
          />
        </div>
        {errors.advance ? (
          <p role="alert" className="text-sm text-destructive">
            {errors.advance}
          </p>
        ) : null}
        <div className="flex items-center justify-between gap-3 border-t pt-2">
          <span className="font-semibold">Balance</span>
          <span className="text-lg font-semibold tabular-nums">
            {formatPaise(balancePaise)}
          </span>
        </div>
        <div
          role="radiogroup"
          aria-label="Payment method"
          className="flex gap-2 border-t pt-3"
        >
          {(["cash", "upi", "card"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={v.method === m}
              className={cn(
                "min-h-9 flex-1 rounded-md border px-2 text-sm font-medium capitalize",
                v.method === m ? "border-primary bg-accent" : "hover:bg-muted",
              )}
              onClick={() => set({ method: m })}
            >
              {m}
            </button>
          ))}
        </div>
      </section>

      {/* Actions */}
      <footer className="flex flex-wrap items-center gap-3 border-t pt-4">
        <Button
          type="button"
          className={cn(field, "w-auto")}
          disabled={pending}
          onClick={() => save(true)}
        >
          {pending ? "Saving…" : "Save Bill"}
        </Button>
        <Button
          type="button"
          variant="outline"
          className={cn(field, "w-auto")}
          disabled={pending}
          onClick={() => save(false)}
        >
          Save as Open Bill
        </Button>
      </footer>
    </div>
  );
}
