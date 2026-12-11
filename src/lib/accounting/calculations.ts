import type {
  CreditBreakdown,
  CustomerCreditBalance,
  DailyCloseoutInput,
  DailyCloseoutMetrics,
  MonthlyCashVsCreditPosition,
  OutflowBreakdown,
  PeriodSummaryMetrics,
} from "./types";
import { normalizeCustomerKey } from "./validation";

function roundPct(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    return 0;
  }
  return Math.round((numerator / denominator) * 10000) / 100;
}

function emptyOutflowBreakdown(): OutflowBreakdown {
  return {
    restockMinor: 0,
    otherMinor: 0,
    totalOutflowsMinor: 0,
    businessOutflowsMinor: 0,
  };
}

function emptyCreditBreakdown(): CreditBreakdown {
  return {
    goodsOnCreditMinor: 0,
    cashLoanMinor: 0,
    totalCreditGivenMinor: 0,
    totalRepaymentsMinor: 0,
    netCreditDeltaMinor: 0,
  };
}

export function summarizeOutflows(
  outflows: DailyCloseoutInput["outflows"],
): OutflowBreakdown {
  const breakdown = emptyOutflowBreakdown();

  for (const item of outflows) {
    if (item.tag === "restock") {
      breakdown.restockMinor += item.amountMinor;
    } else {
      breakdown.otherMinor += item.amountMinor;
    }
  }

  breakdown.totalOutflowsMinor =
    breakdown.restockMinor + breakdown.otherMinor;
  breakdown.businessOutflowsMinor = breakdown.totalOutflowsMinor;

  return breakdown;
}

export function summarizeCredits(
  creditsGiven: DailyCloseoutInput["creditsGiven"],
  creditRepayments: DailyCloseoutInput["creditRepayments"],
): CreditBreakdown {
  const breakdown = emptyCreditBreakdown();

  for (const credit of creditsGiven) {
    if (credit.creditType === "goods_on_credit") {
      breakdown.goodsOnCreditMinor += credit.amountMinor;
    } else {
      breakdown.cashLoanMinor += credit.amountMinor;
    }
  }

  for (const repayment of creditRepayments) {
    breakdown.totalRepaymentsMinor += repayment.amountMinor;
  }

  breakdown.totalCreditGivenMinor =
    breakdown.goodsOnCreditMinor + breakdown.cashLoanMinor;
  breakdown.netCreditDeltaMinor =
    breakdown.totalCreditGivenMinor - breakdown.totalRepaymentsMinor;

  return breakdown;
}

export interface PreviousDayLiquidBalance {
  closingCashMinor: number;
  closingPosMinor: number;
}

/**
 * Computes deterministic daily closeout metrics in integer minor units.
 */
export function calculateDailyCloseout(
  input: DailyCloseoutInput,
  previousBalance?: PreviousDayLiquidBalance | null,
): DailyCloseoutMetrics {
  const priorCash = previousBalance?.closingCashMinor ?? 0;
  const priorPos = previousBalance?.closingPosMinor ?? 0;

  const openingCashMinor = input.openingCashMinor ?? priorCash;
  const openingPosMinor = input.openingPosMinor ?? priorPos;
  const openingLiquidMinor = openingCashMinor + openingPosMinor;

  const closingLiquidMinor = input.closingCashMinor + input.closingPosMinor;
  const liquidDeltaMinor = closingLiquidMinor - openingLiquidMinor;

  const outflows = summarizeOutflows(input.outflows);
  const credits = summarizeCredits(input.creditsGiven, input.creditRepayments);
  const isBaseline = Boolean(input.isBaseline);
  const isDayClosed = input.isDayClosed ?? true;

  if (isBaseline || !isDayClosed) {
    return {
      closeoutDate: input.closeoutDate,
      isBaseline,
      isDayClosed,
      openingCashMinor,
      openingPosMinor,
      openingLiquidMinor,
      closingCashMinor: input.closingCashMinor,
      closingPosMinor: input.closingPosMinor,
      closingLiquidMinor,
      liquidDeltaMinor,
      outflows,
      credits,
      liquidSalesInflowMinor: 0,
      totalCashCollectedMinor: credits.totalRepaymentsMinor,
      totalRevenueMinor: credits.goodsOnCreditMinor,
      operatingProfitMinor: 0,
      operatingNetMarginPct: 0,
      netProfitMinor: 0,
      netMarginPct: 0,
      cashSurplusMinor: 0,
      cashNetMarginPct: 0,
      hasNegativeSalesInflow: false,
    };
  }

  // Cash-flow identity:
  // ClosingLiquid = OpeningLiquid + LiquidSalesInflow + CreditRepayments - TotalOutflows - CashLoans
  const liquidSalesInflowMinor =
    liquidDeltaMinor +
    outflows.totalOutflowsMinor +
    credits.cashLoanMinor -
    credits.totalRepaymentsMinor;

  const totalCashCollectedMinor =
    liquidSalesInflowMinor + credits.totalRepaymentsMinor;
  const totalRevenueMinor =
    liquidSalesInflowMinor + credits.goodsOnCreditMinor;

  const operatingProfitMinor =
    totalRevenueMinor - outflows.businessOutflowsMinor;
  const operatingNetMarginPct = roundPct(
    operatingProfitMinor,
    totalRevenueMinor,
  );

  // Standard net profit deducts all recorded outflows (restock, food/personal, other)
  const netProfitMinor = totalRevenueMinor - outflows.totalOutflowsMinor;
  const netMarginPct = roundPct(netProfitMinor, totalRevenueMinor);

  const cashSurplusMinor =
    liquidSalesInflowMinor - outflows.totalOutflowsMinor;
  const cashNetMarginPct = roundPct(cashSurplusMinor, liquidSalesInflowMinor);

  return {
    closeoutDate: input.closeoutDate,
    isBaseline: false,
    isDayClosed: true,
    openingCashMinor,
    openingPosMinor,
    openingLiquidMinor,
    closingCashMinor: input.closingCashMinor,
    closingPosMinor: input.closingPosMinor,
    closingLiquidMinor,
    liquidDeltaMinor,
    outflows,
    credits,
    liquidSalesInflowMinor,
    totalCashCollectedMinor,
    totalRevenueMinor,
    operatingProfitMinor,
    operatingNetMarginPct,
    netProfitMinor,
    netMarginPct,
    cashSurplusMinor,
    cashNetMarginPct,
    hasNegativeSalesInflow: liquidSalesInflowMinor < 0,
  };
}

/**
 * Sorts daily closeouts chronologically and chains each day's closing liquid balance
 * into the next day's opening balance (unless overridden).
 */
export function calculateLedgerTimeline(
  inputs: DailyCloseoutInput[],
): DailyCloseoutMetrics[] {
  const sorted = [...inputs].sort((a, b) =>
    a.closeoutDate.localeCompare(b.closeoutDate),
  );

  const results: DailyCloseoutMetrics[] = [];
  let prevBalance: PreviousDayLiquidBalance | null = null;

  for (const item of sorted) {
    const metrics = calculateDailyCloseout(item, prevBalance);
    results.push(metrics);
    prevBalance = {
      closingCashMinor: metrics.closingCashMinor,
      closingPosMinor: metrics.closingPosMinor,
    };
  }

  return results;
}

function accumulateOutflows(
  target: OutflowBreakdown,
  source: OutflowBreakdown,
): void {
  target.restockMinor += source.restockMinor;
  target.otherMinor += source.otherMinor;
  target.totalOutflowsMinor += source.totalOutflowsMinor;
  target.businessOutflowsMinor += source.businessOutflowsMinor;
}

function accumulateCredits(
  target: CreditBreakdown,
  source: CreditBreakdown,
): void {
  target.goodsOnCreditMinor += source.goodsOnCreditMinor;
  target.cashLoanMinor += source.cashLoanMinor;
  target.totalCreditGivenMinor += source.totalCreditGivenMinor;
  target.totalRepaymentsMinor += source.totalRepaymentsMinor;
  target.netCreditDeltaMinor += source.netCreditDeltaMinor;
}

/**
 * Aggregates chronological daily metrics over any period or date range.
 */
export function calculatePeriodSummary(
  dailyMetrics: DailyCloseoutMetrics[],
): PeriodSummaryMetrics {
  const sorted = [...dailyMetrics].sort((a, b) =>
    a.closeoutDate.localeCompare(b.closeoutDate),
  );

  const outflows = emptyOutflowBreakdown();
  const credits = emptyCreditBreakdown();

  let operatingDaysCount = 0;
  let baselineDaysCount = 0;
  let liquidSalesInflowMinor = 0;
  let totalCashCollectedMinor = 0;
  let totalRevenueMinor = 0;
  let operatingProfitMinor = 0;
  let netProfitMinor = 0;
  let cashSurplusMinor = 0;

  for (const day of sorted) {
    accumulateOutflows(outflows, day.outflows);
    accumulateCredits(credits, day.credits);

    if (day.isBaseline || !day.isDayClosed) {
      if (day.isBaseline) {
        baselineDaysCount += 1;
      }
      continue;
    }

    operatingDaysCount += 1;
    liquidSalesInflowMinor += day.liquidSalesInflowMinor;
    totalCashCollectedMinor += day.totalCashCollectedMinor;
    totalRevenueMinor += day.totalRevenueMinor;
    operatingProfitMinor += day.operatingProfitMinor;
    netProfitMinor += day.netProfitMinor;
    cashSurplusMinor += day.cashSurplusMinor;
  }

  const first = sorted[0];
  const last = sorted.at(-1);

  return {
    startDate: first?.closeoutDate ?? null,
    endDate: last?.closeoutDate ?? null,
    operatingDaysCount,
    baselineDaysCount,
    endingCashMinor: last?.closingCashMinor ?? 0,
    endingPosMinor: last?.closingPosMinor ?? 0,
    endingLiquidMinor: last?.closingLiquidMinor ?? 0,
    liquidSalesInflowMinor,
    totalCashCollectedMinor,
    totalRevenueMinor,
    outflows,
    credits,
    operatingProfitMinor,
    operatingNetMarginPct: roundPct(operatingProfitMinor, totalRevenueMinor),
    netProfitMinor,
    netMarginPct: roundPct(netProfitMinor, totalRevenueMinor),
    cashSurplusMinor,
    cashNetMarginPct: roundPct(cashSurplusMinor, liquidSalesInflowMinor),
  };
}

/**
 * Groups closeout metrics into monthly cash vs. credit position summaries,
 * including running cumulative outstanding credit across months.
 */
export function calculateMonthlyCashVsCredit(
  dailyMetrics: DailyCloseoutMetrics[],
): MonthlyCashVsCreditPosition[] {
  const sorted = [...dailyMetrics].sort((a, b) =>
    a.closeoutDate.localeCompare(b.closeoutDate),
  );

  const byMonth = new Map<string, DailyCloseoutMetrics[]>();

  for (const day of sorted) {
    const month = day.closeoutDate.slice(0, 7);
    const list = byMonth.get(month);
    if (list) {
      list.push(day);
    } else {
      byMonth.set(month, [day]);
    }
  }

  const monthlyPositions: MonthlyCashVsCreditPosition[] = [];
  let runningOutstandingCreditMinor = 0;

  for (const [month, days] of byMonth.entries()) {
    const summary = calculatePeriodSummary(days);
    runningOutstandingCreditMinor += summary.credits.netCreditDeltaMinor;

    monthlyPositions.push({
      month,
      operatingDaysCount: summary.operatingDaysCount,
      endingCashMinor: summary.endingCashMinor,
      endingPosMinor: summary.endingPosMinor,
      endingLiquidMinor: summary.endingLiquidMinor,
      totalRevenueMinor: summary.totalRevenueMinor,
      totalOutflowsMinor: summary.outflows.totalOutflowsMinor,
      operatingProfitMinor: summary.operatingProfitMinor,
      operatingNetMarginPct: summary.operatingNetMarginPct,
      netProfitMinor: summary.netProfitMinor,
      netMarginPct: summary.netMarginPct,
      creditGivenInMonthMinor: summary.credits.totalCreditGivenMinor,
      goodsOnCreditInMonthMinor: summary.credits.goodsOnCreditMinor,
      cashLoanInMonthMinor: summary.credits.cashLoanMinor,
      creditRepaidInMonthMinor: summary.credits.totalRepaymentsMinor,
      netCreditDeltaInMonthMinor: summary.credits.netCreditDeltaMinor,
      cumulativeOutstandingCreditMinor: runningOutstandingCreditMinor,
      creditShareOfRevenuePct: roundPct(
        summary.credits.goodsOnCreditMinor,
        summary.totalRevenueMinor,
      ),
    });
  }

  return monthlyPositions;
}

/**
 * Aggregates per-customer outstanding credit balances across closeout entries.
 */
export function calculateCustomerCreditLedger(
  inputs: DailyCloseoutInput[],
): CustomerCreditBalance[] {
  const sorted = [...inputs].sort((a, b) =>
    a.closeoutDate.localeCompare(b.closeoutDate),
  );

  const ledger = new Map<string, CustomerCreditBalance>();

  const getOrCreate = (
    rawName: string,
    activityDate: string,
  ): CustomerCreditBalance => {
    const customerKey = normalizeCustomerKey(rawName);
    const existing = ledger.get(customerKey);
    if (existing) {
      if (activityDate > existing.lastActivityDate) {
        existing.lastActivityDate = activityDate;
      }
      return existing;
    }

    const created: CustomerCreditBalance = {
      customerKey,
      customerName: rawName.trim().replace(/\s+/g, " "),
      totalCreditMinor: 0,
      goodsOnCreditMinor: 0,
      cashLoanMinor: 0,
      totalRepaidMinor: 0,
      outstandingMinor: 0,
      lastActivityDate: activityDate,
    };
    ledger.set(customerKey, created);
    return created;
  };

  for (const day of sorted) {
    for (const credit of day.creditsGiven) {
      const entry = getOrCreate(credit.customerName, day.closeoutDate);
      entry.totalCreditMinor += credit.amountMinor;
      if (credit.creditType === "goods_on_credit") {
        entry.goodsOnCreditMinor += credit.amountMinor;
      } else {
        entry.cashLoanMinor += credit.amountMinor;
      }
      entry.outstandingMinor = entry.totalCreditMinor - entry.totalRepaidMinor;
    }

    for (const repayment of day.creditRepayments) {
      const entry = getOrCreate(repayment.customerName, day.closeoutDate);
      entry.totalRepaidMinor += repayment.amountMinor;
      entry.outstandingMinor = entry.totalCreditMinor - entry.totalRepaidMinor;
    }
  }

  return [...ledger.values()].sort(
    (a, b) =>
      b.outstandingMinor - a.outstandingMinor ||
      a.customerName.localeCompare(b.customerName),
  );
}
