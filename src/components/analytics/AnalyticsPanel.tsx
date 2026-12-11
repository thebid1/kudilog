"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  buildAnalyticsViewModel,
  formatMinorCurrency,
  type AnalyticsRangePreset,
  type DailyCloseoutMetrics,
  type MonthlyCashVsCreditPosition,
} from "@/lib/accounting";

interface AnalyticsPanelProps {
  timeline: DailyCloseoutMetrics[];
  monthlyPositions: MonthlyCashVsCreditPosition[];
}

function splitNairaParts(amountMinor: number): {
  whole: string;
  fraction: string;
} {
  const formatted = formatMinorCurrency(amountMinor, "NGN", "en-NG");
  const dotIdx = formatted.lastIndexOf(".");
  if (dotIdx === -1) return { whole: formatted, fraction: "" };
  return {
    whole: formatted.slice(0, dotIdx),
    fraction: formatted.slice(dotIdx),
  };
}

function formatMonthLabel(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  if (!y || !m) return yyyyMm;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-NG", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const RANGE_OPTIONS: Array<{ id: AnalyticsRangePreset; label: string }> = [
  { id: "7d", label: "7D" },
  { id: "30d", label: "30D" },
  { id: "month", label: "Month" },
  { id: "all", label: "All" },
  { id: "custom", label: "Custom" },
];

export function AnalyticsPanel({
  timeline,
  monthlyPositions,
}: AnalyticsPanelProps) {
  const [preset, setPreset] = useState<AnalyticsRangePreset>("30d");
  const [customFrom, setCustomFrom] = useState<string>(
    () => timeline[0]?.closeoutDate ?? "",
  );
  const [customTo, setCustomTo] = useState<string>(
    () => timeline.at(-1)?.closeoutDate ?? "",
  );
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [inspectedDate, setInspectedDate] = useState<string | null>(null);

  const view = useMemo(
    () =>
      buildAnalyticsViewModel(
        timeline,
        monthlyPositions,
        {
          preset,
          fromDate: preset === "custom" ? customFrom || null : null,
          toDate: preset === "custom" ? customTo || null : null,
        },
        selectedMonth,
      ),
    [timeline, monthlyPositions, preset, customFrom, customTo, selectedMonth],
  );

  const chartDays = useMemo(() => view.closedDays.slice(-7), [view.closedDays]);

  const maxChartMinor = useMemo(() => {
    let maxVal = 1;
    for (const day of chartDays) {
      maxVal = Math.max(
        maxVal,
        day.totalRevenueMinor,
        day.outflows.totalOutflowsMinor,
      );
    }
    return maxVal;
  }, [chartDays]);

  const activeInspectedDay = useMemo(() => {
    if (chartDays.length === 0) return null;
    return (
      chartDays.find((d) => d.closeoutDate === inspectedDate) ??
      chartDays.at(-1) ??
      null
    );
  }, [chartDays, inspectedDate]);

  const heroProfitParts = splitNairaParts(view.summary.netProfitMinor);
  const activeMonth = view.activeMonthPosition;

  return (
    <div className="animate-fade-up space-y-6 pt-1">
      {/* Open-Canvas Profit Header */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold text-[var(--text-secondary)]">
            {preset === "all"
              ? "All Time"
              : preset === "month"
                ? "This Month"
                : preset === "custom"
                  ? "Custom Window"
                  : preset.toUpperCase()}{" "}
            · Net Profit
          </span>

          <span
            className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
              view.summary.netMarginPct >= 0
                ? "bg-[var(--green-soft)] text-[var(--green-primary)]"
                : "bg-red-500/10 text-red-600 dark:text-red-400"
            }`}
          >
            {view.summary.netMarginPct >= 0 ? "+" : ""}
            {view.summary.netMarginPct}% margin
          </span>
        </div>

        <p className="tabular-nums mt-1 text-[38px] leading-none font-bold tracking-tight">
          <span className="text-[var(--text-primary)]">
            {heroProfitParts.whole}
          </span>
          <span className="text-[var(--text-muted)]">
            {heroProfitParts.fraction}
          </span>
        </p>

        <p className="tabular-nums mt-2 text-[12px] font-medium text-[var(--text-secondary)]">
          {view.summary.operatingDaysCount} closed day
          {view.summary.operatingDaysCount === 1 ? "" : "s"} · Cash surplus{" "}
          <span className="font-bold text-[var(--text-primary)]">
            {formatMinorCurrency(view.summary.cashSurplusMinor, "NGN", "en-NG")}
          </span>{" "}
          ({view.summary.cashNetMarginPct}%)
        </p>
      </div>

      {/* Date Range Filter Pills */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {RANGE_OPTIONS.map((opt) => {
            const active = preset === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPreset(opt.id)}
                className={`h-8 rounded-full px-3.5 text-[12px] font-bold transition active:scale-95 ${
                  active
                    ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                    : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {preset === "custom" && (
          <div className="grid grid-cols-2 gap-2.5 rounded-[20px] bg-[var(--bg-subtle)] p-3">
            <label className="block">
              <span className="block text-[10px] font-bold tracking-wide text-[var(--text-muted)] uppercase">
                From
              </span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="mt-0.5 w-full bg-transparent text-[13px] font-bold text-[var(--text-primary)] outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-[10px] font-bold tracking-wide text-[var(--text-muted)] uppercase">
                To
              </span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="mt-0.5 w-full bg-transparent text-[13px] font-bold text-[var(--text-primary)] outline-none"
              />
            </label>
          </div>
        )}
      </div>

      {/* Interactive Sales vs. Money Spent Chart */}
      <section className="rounded-[24px] border border-dashed border-[var(--border-dashed)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between">
          <p className="text-[13px] font-bold text-[var(--text-primary)]">
            Sales vs. Money Spent
          </p>
          <div className="flex items-center gap-3 text-[11px] font-semibold text-[var(--text-secondary)]">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[var(--green-primary)]" />
              Sales
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-orange-500" />
              Spent
            </span>
          </div>
        </div>

        {chartDays.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-xs text-[var(--text-muted)]">
              No closed days in this date window yet.
            </p>
            <Link
              href="/closeout"
              className="mt-3 inline-flex h-9 items-center rounded-full bg-[var(--cta-bg)] px-4 text-xs font-bold text-[var(--cta-fg)]"
            >
              Close Today
            </Link>
          </div>
        ) : (
          <>
            <div className="mt-5 flex items-end justify-around gap-2">
              {chartDays.map((day) => {
                const selected =
                  activeInspectedDay?.closeoutDate === day.closeoutDate;
                const revPct = Math.max(
                  10,
                  Math.round(
                    (Math.max(0, day.totalRevenueMinor) / maxChartMinor) * 100,
                  ),
                );
                const outPct = Math.max(
                  8,
                  Math.round(
                    (day.outflows.totalOutflowsMinor / maxChartMinor) * 100,
                  ),
                );

                return (
                  <button
                    key={day.closeoutDate}
                    type="button"
                    onClick={() => setInspectedDate(day.closeoutDate)}
                    className={`flex flex-1 flex-col items-center gap-2 rounded-2xl py-1.5 transition ${
                      selected ? "bg-[var(--bg-subtle)]" : ""
                    }`}
                  >
                    <div className="flex h-24 w-full items-end justify-center gap-1">
                      <div
                        className="w-3 rounded-t-md bg-[var(--green-primary)] transition-all duration-300"
                        style={{ height: `${revPct}%` }}
                      />
                      <div
                        className="w-3 rounded-t-md bg-orange-500/85 transition-all duration-300"
                        style={{ height: `${outPct}%` }}
                      />
                    </div>
                    <span className="tabular-nums text-[10px] font-bold text-[var(--text-muted)]">
                      {day.closeoutDate.slice(5)}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeInspectedDay && (
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-dashed)] pt-3">
                <div className="min-w-0">
                  <p className="text-[12px] font-bold text-[var(--text-primary)]">
                    {activeInspectedDay.closeoutDate}
                  </p>
                  <p className="tabular-nums truncate text-[11px] text-[var(--text-secondary)]">
                    Sales{" "}
                    {formatMinorCurrency(
                      activeInspectedDay.totalRevenueMinor,
                      "NGN",
                      "en-NG",
                    )}{" "}
                    · Spent{" "}
                    {formatMinorCurrency(
                      activeInspectedDay.outflows.totalOutflowsMinor,
                      "NGN",
                      "en-NG",
                    )}
                  </p>
                </div>
                <Link
                  href={`/closeout?date=${activeInspectedDay.closeoutDate}`}
                  className="shrink-0 rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[11px] font-bold text-[var(--text-primary)]"
                >
                  Edit
                </Link>
              </div>
            )}
          </>
        )}
      </section>

      {/* Where Money Went (Restock vs Other) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-semibold text-[var(--text-secondary)]">
            Where Money Went
          </h2>
          <span className="tabular-nums text-[12px] font-bold text-[var(--text-primary)]">
            {formatMinorCurrency(
              view.summary.outflows.totalOutflowsMinor,
              "NGN",
              "en-NG",
            )}
          </span>
        </div>

        {/* Clean Category Ratio Bar */}
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
          {view.summary.outflows.totalOutflowsMinor > 0 && (
            <>
              <div
                className="bg-[var(--green-primary)] transition-all duration-300"
                style={{ width: `${view.restockSharePct}%` }}
              />
              <div
                className="bg-orange-500 transition-all duration-300"
                style={{ width: `${view.otherSharePct}%` }}
              />
            </>
          )}
        </div>

        <div className="divide-y divide-[var(--border-dashed)] border-y border-[var(--border-dashed)]">
          <div className="flex items-center justify-between py-3">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--green-primary)]" />
              <span className="text-[14px] font-medium text-[var(--text-primary)]">
                Restock ({view.restockSharePct}%)
              </span>
            </div>
            <span className="tabular-nums text-[14px] font-bold text-[var(--text-primary)]">
              {formatMinorCurrency(
                view.summary.outflows.restockMinor,
                "NGN",
                "en-NG",
              )}
            </span>
          </div>

          <div className="flex items-center justify-between py-3">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />
              <span className="text-[14px] font-medium text-[var(--text-primary)]">
                Other ({view.otherSharePct}%)
              </span>
            </div>
            <span className="tabular-nums text-[14px] font-bold text-[var(--text-primary)]">
              {formatMinorCurrency(
                view.summary.outflows.otherMinor,
                "NGN",
                "en-NG",
              )}
            </span>
          </div>

          <div className="flex items-center justify-between py-3">
            <span className="text-[14px] font-medium text-[var(--text-secondary)]">
              Period Sales Value
            </span>
            <span className="tabular-nums text-[14px] font-bold text-[var(--text-primary)]">
              {formatMinorCurrency(
                view.summary.totalRevenueMinor,
                "NGN",
                "en-NG",
              )}
            </span>
          </div>
        </div>
      </section>

      {/* Monthly Cash vs. Credit Position */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold text-[var(--text-secondary)]">
            Monthly Cash vs. Credit
          </h2>
          {monthlyPositions.length > 1 && (
            <div className="flex flex-wrap justify-end gap-1">
              {monthlyPositions.map((pos) => {
                const isSelected = activeMonth?.month === pos.month;
                return (
                  <button
                    key={pos.month}
                    type="button"
                    onClick={() => setSelectedMonth(pos.month)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                      isSelected
                        ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {formatMonthLabel(pos.month)}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="divide-y divide-[var(--border-dashed)] border-y border-[var(--border-dashed)]">
          <div className="flex items-center justify-between py-3">
            <div>
              <p className="text-[14px] font-medium text-[var(--text-primary)]">
                Ending Liquid (Cash + POS)
              </p>
              <p className="tabular-nums text-[11px] text-[var(--text-muted)]">
                Cash{" "}
                {formatMinorCurrency(
                  activeMonth?.endingCashMinor ?? 0,
                  "NGN",
                  "en-NG",
                )}{" "}
                · POS{" "}
                {formatMinorCurrency(
                  activeMonth?.endingPosMinor ?? 0,
                  "NGN",
                  "en-NG",
                )}
              </p>
            </div>
            <span className="tabular-nums text-[14px] font-bold text-[var(--text-primary)]">
              {formatMinorCurrency(
                activeMonth?.endingLiquidMinor ?? 0,
                "NGN",
                "en-NG",
              )}
            </span>
          </div>

          <div className="flex items-center justify-between py-3">
            <div>
              <p className="text-[14px] font-medium text-[var(--text-primary)]">
                Credit Given vs. Repaid
              </p>
              <p className="tabular-nums text-[11px] text-[var(--text-muted)]">
                {activeMonth ? formatMonthLabel(activeMonth.month) : "Current"} ·{" "}
                {activeMonth?.creditShareOfRevenuePct ?? 0}% of sales on credit
              </p>
            </div>
            <span className="tabular-nums text-[13px] font-bold text-[var(--text-primary)]">
              {formatMinorCurrency(
                activeMonth?.creditGivenInMonthMinor ?? 0,
                "NGN",
                "en-NG",
              )}{" "}
              /{" "}
              <span className="text-[var(--green-primary)]">
                {formatMinorCurrency(
                  activeMonth?.creditRepaidInMonthMinor ?? 0,
                  "NGN",
                  "en-NG",
                )}
              </span>
            </span>
          </div>

          <div className="flex items-center justify-between py-3">
            <span className="text-[14px] font-medium text-[var(--text-secondary)]">
              Owed by Customers (Cumulative)
            </span>
            <span className="tabular-nums text-[14px] font-bold text-[var(--text-primary)]">
              {formatMinorCurrency(
                activeMonth?.cumulativeOutstandingCreditMinor ?? 0,
                "NGN",
                "en-NG",
              )}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
