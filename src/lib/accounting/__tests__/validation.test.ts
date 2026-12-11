import { describe, expect, it } from "vitest";
import {
  DailyCloseoutInputSchema,
  formatMinorCurrency,
  majorToMinorUnits,
  normalizeCustomerKey,
} from "@/lib/accounting";

describe("accounting validation & currency helpers", () => {
  it("validates a complete daily closeout payload", () => {
    const parsed = DailyCloseoutInputSchema.safeParse({
      closeoutDate: "2026-11-30",
      closingCashMinor: 150000,
      closingPosMinor: 250000,
      outflows: [{ amountMinor: 50000, tag: "restock", note: "Sugar" }],
      creditsGiven: [
        {
          customerName: "Musa",
          creditType: "goods_on_credit",
          amountMinor: 100000,
        },
      ],
      creditRepayments: [{ customerName: "Musa", amountMinor: 50000 }],
    });

    expect(parsed.success).toBe(true);
  });

  it("rejects invalid calendar dates, floats, and negative outflow amounts", () => {
    const invalidDate = DailyCloseoutInputSchema.safeParse({
      closeoutDate: "2026-02-30",
      closingCashMinor: 100,
      closingPosMinor: 0,
      outflows: [],
      creditsGiven: [],
      creditRepayments: [],
    });
    expect(invalidDate.success).toBe(false);

    const floatCash = DailyCloseoutInputSchema.safeParse({
      closeoutDate: "2026-11-30",
      closingCashMinor: 100.5,
      closingPosMinor: 0,
      outflows: [],
      creditsGiven: [],
      creditRepayments: [],
    });
    expect(floatCash.success).toBe(false);

    const zeroOutflow = DailyCloseoutInputSchema.safeParse({
      closeoutDate: "2026-11-30",
      closingCashMinor: 100,
      closingPosMinor: 0,
      outflows: [{ amountMinor: 0, tag: "other" }],
      creditsGiven: [],
      creditRepayments: [],
    });
    expect(zeroOutflow.success).toBe(false);
  });

  it("converts major units to integer minor units safely", () => {
    expect(majorToMinorUnits("1250.50")).toBe(125050);
    expect(majorToMinorUnits(19.99)).toBe(1999);
    expect(() => majorToMinorUnits("not-a-number")).toThrow();
  });

  it("normalizes customer keys and formats currency", () => {
    expect(normalizeCustomerKey("  Chinedu   Okafor ")).toBe("chinedu okafor");
    expect(formatMinorCurrency(125050, "USD", "en-US")).toBe("$1,250.50");
  });
});
