import { describe, expect, it } from "vitest";
import {
  calculateCustomerCreditLedger,
  calculateDailyCloseout,
  calculateLedgerTimeline,
  calculateMonthlyCashVsCredit,
  calculatePeriodSummary,
  type DailyCloseoutInput,
} from "@/lib/accounting";

describe("calculateDailyCloseout", () => {
  it("computes daily inflow, revenue, outflows, operating profit, and cash surplus accurately", () => {
    const day: DailyCloseoutInput = {
      closeoutDate: "2026-11-15",
      closingCashMinor: 2050000, // 20,500.00
      closingPosMinor: 1000000, // 10,000.00 -> closingLiquid = 30,500.00
      outflows: [
        { amountMinor: 300000, tag: "restock", note: "Drinks" },
        { amountMinor: 150000, tag: "other", note: "Fuel & bags" },
      ],
      creditsGiven: [
        {
          customerName: "Amina",
          creditType: "goods_on_credit",
          amountMinor: 500000,
        },
        {
          customerName: "Bola",
          creditType: "cash_loan",
          amountMinor: 200000,
        },
      ],
      creditRepayments: [
        {
          customerName: "Chinedu",
          amountMinor: 150000,
          paymentChannel: "cash",
        },
      ],
    };

    const result = calculateDailyCloseout(day, {
      closingCashMinor: 1000000,
      closingPosMinor: 500000,
    }); // openingLiquid = 15,000.00

    // deltaLiquid = 30,500 - 15,000 = 15,500
    // totalOutflows = 3,000 + 1,500 = 4,500
    // liquidSalesInflow = 15,500 + 4,500 + 2,000 (cashLoan) - 1,500 (repayment) = 20,500
    expect(result.openingLiquidMinor).toBe(1500000);
    expect(result.closingLiquidMinor).toBe(3050000);
    expect(result.liquidDeltaMinor).toBe(1550000);
    expect(result.outflows.totalOutflowsMinor).toBe(450000);
    expect(result.outflows.businessOutflowsMinor).toBe(450000);
    expect(result.liquidSalesInflowMinor).toBe(2050000);
    expect(result.totalCashCollectedMinor).toBe(2200000); // 20,500 + 1,500
    expect(result.totalRevenueMinor).toBe(2550000); // 20,500 + 5,000 goods on credit
    expect(result.operatingProfitMinor).toBe(2100000); // 25,500 - 4,500 outflows
    expect(result.operatingNetMarginPct).toBe(82.35);
    expect(result.netProfitMinor).toBe(2100000); // 25,500 - 4,500 outflows
    expect(result.netMarginPct).toBe(82.35);
    expect(result.cashSurplusMinor).toBe(1600000); // 20,500 - 4,500 all outflows
    expect(result.cashNetMarginPct).toBe(78.05);
    expect(result.hasNegativeSalesInflow).toBe(false);
  });

  it("handles baseline day without inflating sales or profit", () => {
    const baseline: DailyCloseoutInput = {
      closeoutDate: "2026-11-01",
      closingCashMinor: 5000000,
      closingPosMinor: 2500000,
      isBaseline: true,
      outflows: [],
      creditsGiven: [],
      creditRepayments: [],
    };

    const result = calculateDailyCloseout(baseline);
    expect(result.isBaseline).toBe(true);
    expect(result.closingLiquidMinor).toBe(7500000);
    expect(result.liquidSalesInflowMinor).toBe(0);
    expect(result.totalRevenueMinor).toBe(0);
    expect(result.operatingProfitMinor).toBe(0);
    expect(result.operatingNetMarginPct).toBe(0);
  });

  it("handles an open-only day (isDayClosed: false) without computing premature profit", () => {
    const openDay: DailyCloseoutInput = {
      closeoutDate: "2026-12-04",
      openingCashMinor: 3900000,
      openingPosMinor: 1720000,
      closingCashMinor: 3900000,
      closingPosMinor: 1720000,
      isDayClosed: false,
      outflows: [],
      creditsGiven: [],
      creditRepayments: [],
    };

    const result = calculateDailyCloseout(openDay);
    expect(result.isDayClosed).toBe(false);
    expect(result.openingLiquidMinor).toBe(5620000);
    expect(result.closingLiquidMinor).toBe(5620000);
    expect(result.liquidSalesInflowMinor).toBe(0);
    expect(result.operatingProfitMinor).toBe(0);
  });

  it("preserves negative sales inflow and flags reconciliation warning", () => {
    const shortfall: DailyCloseoutInput = {
      closeoutDate: "2026-11-16",
      closingCashMinor: 500000,
      closingPosMinor: 0,
      outflows: [],
      creditsGiven: [],
      creditRepayments: [],
    };

    const result = calculateDailyCloseout(shortfall, {
      closingCashMinor: 1000000,
      closingPosMinor: 0,
    });

    expect(result.liquidSalesInflowMinor).toBe(-500000);
    expect(result.hasNegativeSalesInflow).toBe(true);
    expect(result.operatingNetMarginPct).toBe(0);
    expect(result.cashNetMarginPct).toBe(0);
  });
});

describe("calculateLedgerTimeline, calculatePeriodSummary & calculateMonthlyCashVsCredit", () => {
  const sampleDays: DailyCloseoutInput[] = [
    // Deliberately unsorted to verify chronological sorting
    {
      closeoutDate: "2026-12-02",
      closingCashMinor: 3500000,
      closingPosMinor: 2000000,
      outflows: [{ amountMinor: 1000000, tag: "restock" }],
      creditsGiven: [],
      creditRepayments: [{ customerName: "Amina", amountMinor: 400000 }],
    },
    {
      closeoutDate: "2026-11-01",
      closingCashMinor: 2000000,
      closingPosMinor: 1000000,
      isBaseline: true,
      outflows: [],
      creditsGiven: [],
      creditRepayments: [],
    },
    {
      closeoutDate: "2026-11-15",
      closingCashMinor: 2500000,
      closingPosMinor: 1500000,
      outflows: [
        { amountMinor: 500000, tag: "restock" },
        { amountMinor: 200000, tag: "other" },
      ],
      creditsGiven: [
        {
          customerName: "Amina",
          creditType: "goods_on_credit",
          amountMinor: 600000,
        },
      ],
      creditRepayments: [],
    },
  ];

  it("chains daily balances chronologically and computes period totals", () => {
    const timeline = calculateLedgerTimeline(sampleDays);
    expect(timeline.map((d) => d.closeoutDate)).toEqual([
      "2026-11-01",
      "2026-11-15",
      "2026-12-02",
    ]);

    // Nov 15: open 30,000 -> close 40,000 (+10,000), outflows 7,000 -> liquidSales = 17,000
    // revenue = 17,000 + 6,000 = 23,000; outflows = 7,000 -> netProfit = 16,000
    expect(timeline[1]?.liquidSalesInflowMinor).toBe(1700000);
    expect(timeline[1]?.totalRevenueMinor).toBe(2300000);
    expect(timeline[1]?.netProfitMinor).toBe(1600000);

    // Dec 2: open 40,000 -> close 55,000 (+15,000), outflows 10,000, repay 4,000 -> liquidSales = 21,000
    // revenue = 21,000; outflows = 10,000 -> netProfit = 11,000
    expect(timeline[2]?.openingLiquidMinor).toBe(4000000);
    expect(timeline[2]?.liquidSalesInflowMinor).toBe(2100000);
    expect(timeline[2]?.netProfitMinor).toBe(1100000);

    const period = calculatePeriodSummary(timeline);
    expect(period.operatingDaysCount).toBe(2);
    expect(period.baselineDaysCount).toBe(1);
    expect(period.totalRevenueMinor).toBe(4400000);
    expect(period.netProfitMinor).toBe(2700000);
    expect(period.netMarginPct).toBe(61.36);
    expect(period.endingLiquidMinor).toBe(5500000);
  });

  it("computes monthly cash vs. credit position and running cumulative credit", () => {
    const timeline = calculateLedgerTimeline(sampleDays);
    const monthly = calculateMonthlyCashVsCredit(timeline);

    expect(monthly).toHaveLength(2);
    expect(monthly[0]?.month).toBe("2026-11");
    expect(monthly[0]?.endingLiquidMinor).toBe(4000000);
    expect(monthly[0]?.creditGivenInMonthMinor).toBe(600000);
    expect(monthly[0]?.creditRepaidInMonthMinor).toBe(0);
    expect(monthly[0]?.cumulativeOutstandingCreditMinor).toBe(600000);
    expect(monthly[0]?.creditShareOfRevenuePct).toBe(26.09);

    expect(monthly[1]?.month).toBe("2026-12");
    expect(monthly[1]?.endingLiquidMinor).toBe(5500000);
    expect(monthly[1]?.creditRepaidInMonthMinor).toBe(400000);
    expect(monthly[1]?.netCreditDeltaInMonthMinor).toBe(-400000);
    expect(monthly[1]?.cumulativeOutstandingCreditMinor).toBe(200000);
  });

  it("aggregates customer credit ledger with case/whitespace normalization", () => {
    const ledger = calculateCustomerCreditLedger([
      ...sampleDays,
      {
        closeoutDate: "2026-12-03",
        closingCashMinor: 3600000,
        closingPosMinor: 2000000,
        outflows: [],
        creditsGiven: [
          {
            customerName: "  amina  ",
            creditType: "cash_loan",
            amountMinor: 100000,
          },
          {
            customerName: "Zainab",
            creditType: "goods_on_credit",
            amountMinor: 800000,
          },
        ],
        creditRepayments: [],
      },
    ]);

    expect(ledger).toHaveLength(2);
    expect(ledger[0]?.customerName).toBe("Zainab");
    expect(ledger[0]?.outstandingMinor).toBe(800000);

    expect(ledger[1]?.customerKey).toBe("amina");
    expect(ledger[1]?.goodsOnCreditMinor).toBe(600000);
    expect(ledger[1]?.cashLoanMinor).toBe(100000);
    expect(ledger[1]?.totalRepaidMinor).toBe(400000);
    expect(ledger[1]?.outstandingMinor).toBe(300000);
    expect(ledger[1]?.lastActivityDate).toBe("2026-12-03");
  });
});
