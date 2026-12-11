import { calculatePeriodSummary } from "./calculations";
import type {
  DailyCloseoutMetrics,
  MonthlyCashVsCreditPosition,
  PeriodSummaryMetrics,
} from "./types";

export type AnalyticsRangePreset = "7d" | "30d" | "month" | "all" | "custom";

export interface AnalyticsDateWindow {
  preset: AnalyticsRangePreset;
  fromDate?: string | null;
  toDate?: string | null;
  referenceDate?: string;
}

function shiftDateUtc(calendarDate: string, daysOffset: number): string {
  const [y, m, d] = calendarDate.split("-").map(Number);
  if (!y || !m || !d) return calendarDate;
  const dt = new Date(Date.UTC(y, m - 1, d + daysOffset));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function filterTimelineByRange(
  timeline: DailyCloseoutMetrics[],
  window: AnalyticsDateWindow,
): DailyCloseoutMetrics[] {
  const sorted = [...timeline].sort((a, b) =>
    a.closeoutDate.localeCompare(b.closeoutDate),
  );
  if (sorted.length === 0) return [];

  const anchorDate =
    window.referenceDate ?? sorted.at(-1)?.closeoutDate ?? "1970-01-01";

  if (window.preset === "all") {
    return sorted;
  }

  if (window.preset === "custom") {
    return sorted.filter((day) => {
      if (window.fromDate && day.closeoutDate < window.fromDate) return false;
      if (window.toDate && day.closeoutDate > window.toDate) return false;
      return true;
    });
  }

  if (window.preset === "month") {
    const activeMonth = anchorDate.slice(0, 7);
    return sorted.filter((day) => day.closeoutDate.startsWith(activeMonth));
  }

  const lookbackDays = window.preset === "7d" ? 6 : 29;
  const startBound = shiftDateUtc(anchorDate, -lookbackDays);

  return sorted.filter(
    (day) => day.closeoutDate >= startBound && day.closeoutDate <= anchorDate,
  );
}

export interface AnalyticsViewModel {
  filteredTimeline: DailyCloseoutMetrics[];
  closedDays: DailyCloseoutMetrics[];
  summary: PeriodSummaryMetrics;
  restockSharePct: number;
  otherSharePct: number;
  activeMonthPosition: MonthlyCashVsCreditPosition | null;
}

export function buildAnalyticsViewModel(
  timeline: DailyCloseoutMetrics[],
  monthlyPositions: MonthlyCashVsCreditPosition[],
  window: AnalyticsDateWindow,
  selectedMonth?: string | null,
): AnalyticsViewModel {
  const filteredTimeline = filterTimelineByRange(timeline, window);
  const closedDays = filteredTimeline.filter(
    (day) => !day.isBaseline && day.isDayClosed,
  );
  const summary = calculatePeriodSummary(filteredTimeline);

  const totalSpent = summary.outflows.totalOutflowsMinor;
  const restockSharePct =
    totalSpent > 0
      ? Math.round((summary.outflows.restockMinor / totalSpent) * 100)
      : 0;
  const otherSharePct = totalSpent > 0 ? 100 - restockSharePct : 0;

  const targetMonth =
    selectedMonth ??
    filteredTimeline.at(-1)?.closeoutDate.slice(0, 7) ??
    monthlyPositions.at(-1)?.month ??
    null;

  const activeMonthPosition = targetMonth
    ? (monthlyPositions.find((m) => m.month === targetMonth) ??
      monthlyPositions.at(-1) ??
      null)
    : (monthlyPositions.at(-1) ?? null);

  return {
    filteredTimeline,
    closedDays,
    summary,
    restockSharePct,
    otherSharePct,
    activeMonthPosition,
  };
}
