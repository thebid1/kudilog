import { describe, expect, it } from "vitest";
import {
  buildAnalyticsViewModel,
  calculateCustomerCreditLedger,
  calculateLedgerTimeline,
  calculateMonthlyCashVsCredit,
  filterTimelineByRange,
  type DailyCloseoutInput,
} from "@/lib/accounting";

const MULTI_MONTH_DATASET: DailyCloseoutInput[] = [
  // October baseline
  {
    closeoutDate: "2026-10-31",
    closingCashMinor: 5000000,
    closingPosMinor: 2000000,
    isBaseline: true,
    isDayClosed: true,
    outflows: [],
    creditsGiven: [],
    creditRepayments: [],
  },
  // November operating day 1: goods on credit + restock
  {
    closeoutDate: "2026-11-10",
    closingCashMinor: 5400000,
    closingPosMinor: 2200000,
    isDayClosed: true,
    outflows: [
      { amountMinor: 600000, tag: "restock" },
      { amountMinor: 200000, tag: "other" },
    ],
    creditsGiven: [
      {
        customerName: "Bola Adeyemi",
        creditType: "goods_on_credit",
        amountMinor: 500000,
      },
    ],
    creditRepayments: [],
  },
  // November operating day 2: partial repayment
  {
    closeoutDate: "2026-11-28",
    closingCashMinor: 5750000,
    closingPosMinor: 2400000,
    isDayClosed: true,
    outflows: [{ amountMinor: 400000, tag: "restock" }],
    creditsGiven: [],
    creditRepayments: [
      {
        customerName: "Bola Adeyemi",
        amountMinor: 200000,
        paymentChannel: "cash",
      },
    ],
  },
  // December operating day 1: within 7D window from 2026-12-07
  {
    closeoutDate: "2026-12-02",
    closingCashMinor: 6150000,
    closingPosMinor: 2600000,
    isDayClosed: true,
    outflows: [
      { amountMinor: 500000, tag: "restock" },
      { amountMinor: 250000, tag: "other" },
    ],
    creditsGiven: [
      {
        customerName: "Chinedu Okeke",
        creditType: "cash_loan",
        amountMinor: 300000,
      },
    ],
    creditRepayments: [],
  },
  // December operating day 2
  {
    closeoutDate: "2026-12-07",
    closingCashMinor: 6500000,
    closingPosMinor: 2800000,
    isDayClosed: true,
    outflows: [{ amountMinor: 300000, tag: "restock" }],
    creditsGiven: [],
    creditRepayments: [
      {
        customerName: "Bola Adeyemi",
        amountMinor: 150000,
        paymentChannel: "pos",
      },
    ],
  },
];

describe("Stage 5 Multi-Month Analytics, Range Filters & Cash vs Credit", () => {
  const timeline = calculateLedgerTimeline(MULTI_MONTH_DATASET);
  const monthly = calculateMonthlyCashVsCredit(timeline);

  it("filters timeline accurately across 7d, 30d, month, custom, and all presets", () => {
    const sevenDays = filterTimelineByRange(timeline, { preset: "7d" });
    expect(sevenDays.map((d) => d.closeoutDate)).toEqual([
      "2026-12-02",
      "2026-12-07",
    ]);

    const thirtyDays = filterTimelineByRange(timeline, { preset: "30d" });
    expect(thirtyDays.map((d) => d.closeoutDate)).toEqual([
      "2026-11-10",
      "2026-11-28",
      "2026-12-02",
      "2026-12-07",
    ]);

    const decMonth = filterTimelineByRange(timeline, { preset: "month" });
    expect(decMonth.map((d) => d.closeoutDate)).toEqual([
      "2026-12-02",
      "2026-12-07",
    ]);

    const novCustom = filterTimelineByRange(timeline, {
      preset: "custom",
      fromDate: "2026-11-01",
      toDate: "2026-11-30",
    });
    expect(novCustom.map((d) => d.closeoutDate)).toEqual([
      "2026-11-10",
      "2026-11-28",
    ]);

    const allDays = filterTimelineByRange(timeline, { preset: "all" });
    expect(allDays).toHaveLength(5);
  });

  it("computes spend category shares and period totals matching the deterministic engine", () => {
    const view = buildAnalyticsViewModel(timeline, monthly, { preset: "month" });

    // December outflows: 500k + 300k restock = 800k, 250k other -> 1.05M total
    expect(view.summary.operatingDaysCount).toBe(2);
    expect(view.summary.outflows.restockMinor).toBe(800000);
    expect(view.summary.outflows.otherMinor).toBe(250000);
    expect(view.summary.outflows.totalOutflowsMinor).toBe(1050000);
    expect(view.restockSharePct).toBe(76);
    expect(view.otherSharePct).toBe(24);
  });

  it("carries running cumulative outstanding credit accurately across months", () => {
    expect(monthly).toHaveLength(3); // 2026-10, 2026-11, 2026-12

    const nov = monthly.find((m) => m.month === "2026-11");
    const dec = monthly.find((m) => m.month === "2026-12");

    // Nov: gave 500k goods, repaid 200k => net +300k cumulative
    expect(nov?.creditGivenInMonthMinor).toBe(500000);
    expect(nov?.creditRepaidInMonthMinor).toBe(200000);
    expect(nov?.cumulativeOutstandingCreditMinor).toBe(300000);

    // Dec: gave 300k cash loan, repaid 150k => net +150k => cumulative 450k
    expect(dec?.creditGivenInMonthMinor).toBe(300000);
    expect(dec?.creditRepaidInMonthMinor).toBe(150000);
    expect(dec?.cumulativeOutstandingCreditMinor).toBe(450000);

    // Matches per-customer credit ledger total
    const ledger = calculateCustomerCreditLedger(MULTI_MONTH_DATASET);
    const totalCustomerOwed = ledger.reduce(
      (sum, c) => sum + c.outstandingMinor,
      0,
    );
    expect(totalCustomerOwed).toBe(450000);
  });
});
