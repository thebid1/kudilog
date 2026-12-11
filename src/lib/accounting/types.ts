export type OutflowTag = "restock" | "other";

export type CreditType = "goods_on_credit" | "cash_loan";

export type PaymentChannel = "cash" | "pos";

export interface OutflowItem {
  id?: string;
  amountMinor: number;
  tag: OutflowTag;
  note?: string | null;
}

export interface CreditGivenItem {
  id?: string;
  customerName: string;
  creditType: CreditType;
  amountMinor: number;
  note?: string | null;
}

export interface CreditRepaymentItem {
  id?: string;
  customerName: string;
  amountMinor: number;
  paymentChannel?: PaymentChannel;
  note?: string | null;
}

export interface DailyCloseoutInput {
  closeoutDate: string; // YYYY-MM-DD
  closingCashMinor: number;
  closingPosMinor: number;
  openingCashMinor?: number | null;
  openingPosMinor?: number | null;
  isBaseline?: boolean;
  isDayClosed?: boolean;
  outflows: OutflowItem[];
  creditsGiven: CreditGivenItem[];
  creditRepayments: CreditRepaymentItem[];
}

export interface OutflowBreakdown {
  restockMinor: number;
  otherMinor: number;
  totalOutflowsMinor: number;
  businessOutflowsMinor: number;
}

export interface CreditBreakdown {
  goodsOnCreditMinor: number;
  cashLoanMinor: number;
  totalCreditGivenMinor: number;
  totalRepaymentsMinor: number;
  netCreditDeltaMinor: number;
}

export interface DailyCloseoutMetrics {
  closeoutDate: string;
  isBaseline: boolean;
  isDayClosed: boolean;
  openingCashMinor: number;
  openingPosMinor: number;
  openingLiquidMinor: number;
  closingCashMinor: number;
  closingPosMinor: number;
  closingLiquidMinor: number;
  liquidDeltaMinor: number;
  outflows: OutflowBreakdown;
  credits: CreditBreakdown;
  liquidSalesInflowMinor: number;
  totalCashCollectedMinor: number;
  totalRevenueMinor: number;
  operatingProfitMinor: number;
  operatingNetMarginPct: number;
  netProfitMinor: number;
  netMarginPct: number;
  cashSurplusMinor: number;
  cashNetMarginPct: number;
  hasNegativeSalesInflow: boolean;
}

export interface PeriodSummaryMetrics {
  startDate: string | null;
  endDate: string | null;
  operatingDaysCount: number;
  baselineDaysCount: number;
  endingCashMinor: number;
  endingPosMinor: number;
  endingLiquidMinor: number;
  liquidSalesInflowMinor: number;
  totalCashCollectedMinor: number;
  totalRevenueMinor: number;
  outflows: OutflowBreakdown;
  credits: CreditBreakdown;
  operatingProfitMinor: number;
  operatingNetMarginPct: number;
  netProfitMinor: number;
  netMarginPct: number;
  cashSurplusMinor: number;
  cashNetMarginPct: number;
}

export interface MonthlyCashVsCreditPosition {
  month: string; // YYYY-MM
  operatingDaysCount: number;
  endingCashMinor: number;
  endingPosMinor: number;
  endingLiquidMinor: number;
  totalRevenueMinor: number;
  totalOutflowsMinor: number;
  operatingProfitMinor: number;
  operatingNetMarginPct: number;
  netProfitMinor: number;
  netMarginPct: number;
  creditGivenInMonthMinor: number;
  goodsOnCreditInMonthMinor: number;
  cashLoanInMonthMinor: number;
  creditRepaidInMonthMinor: number;
  netCreditDeltaInMonthMinor: number;
  cumulativeOutstandingCreditMinor: number;
  creditShareOfRevenuePct: number;
}

export interface CustomerCreditBalance {
  customerKey: string;
  customerName: string;
  totalCreditMinor: number;
  goodsOnCreditMinor: number;
  cashLoanMinor: number;
  totalRepaidMinor: number;
  outstandingMinor: number;
  lastActivityDate: string;
}
