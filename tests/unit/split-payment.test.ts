import { describe, expect, it } from "vitest";
import {
  emptyMoneyForm,
  emptySplitPart,
  splitTotal,
  validateSplit,
  type ProviderChoice,
} from "@/lib/payments/form";

const TODAY = "2026-12-09";
const providers: ProviderChoice[] = [
  { id: 1, name: "PhonePe", method: "upi", active: true },
];
const shared = emptyMoneyForm("11111111-1111-4111-8111-111111111111", TODAY);
const cash = { ...emptySplitPart("cash"), amount: "4000", files: 0 };
const upi = {
  ...emptySplitPart("upi"),
  amount: "4000",
  providerId: "1",
  files: 1,
};
const check = (parts: Parameters<typeof validateSplit>[0]) =>
  validateSplit(parts, shared, { today: TODAY, providers });

describe("split payment", () => {
  it("SPL-01: 4,000 cash and 4,000 UPI add up to 8,000 and are accepted", () => {
    expect(splitTotal([cash, upi])).toBe(800_000);
    expect(check([cash, upi])).toEqual([{}, {}]);
  });
  it("SPL-02: the UPI part still needs its app and screenshot; the cash part does not", () => {
    const [c, u] = check([cash, { ...upi, providerId: "", files: 0 }]);
    expect(c).toEqual({});
    expect(u.providerId).toBeDefined();
    expect(u.files).toBeDefined();
  });
  it("SPL-03: an empty or zero part is refused and adds nothing to the total", () => {
    const empty = { ...cash, amount: "" };
    expect(splitTotal([empty, upi])).toBe(400_000);
    expect(
      check([empty, { ...cash, amount: "0" }]).map((e) => !!e.amount),
    ).toEqual([true, true]);
  });
});
