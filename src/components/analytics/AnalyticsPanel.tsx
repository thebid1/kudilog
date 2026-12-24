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

const RANGE_OPTIONS: Array<{ id: AnalyticsRangePreset; label: string }> = [
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "month", label: "This month" },
  { id: "all", label: "All time" },
  { id: "custom", label: "Pick dates" },
];

function formatMonthLabel(yyyyMm: string): string {
  const [year, month] = yyyyMm.split("-").map(Number);
  if (!year || !month) return yyyyMm;
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-NG", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatDayLabel(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-NG", {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function money(amountMinor: number): string {
  return formatMinorCurrency(amountMinor, "NGN", "en-NG");
}

export function AnalyticsPanel({
  timeline,
  monthlyPositions,
}: AnalyticsPanelProps) {
  const [preset, setPreset] = useState<AnalyticsRangePreset>("30d");
  const [customFrom, setCustomFrom] = useState(
    () => timeline[0]?.closeoutDate ?? "",
  );
  const [customTo, setCustomTo] = useState(
    () => timeline.at(-1)?.closeoutDate ?? "",
  );
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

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

  const recentDays = useMemo(() => view.closedDays.slice(-7), [view.closedDays]);
  const inspectedDay =
    recentDays.find((day) => day.closeoutDate === selectedDate) ??
    recentDays.at(-1) ??
    null;
  const maxDayTotal = Math.max(
    1,
    ...recentDays.map((day) =>
      Math.max(day.totalRevenueMinor, day.outflows.totalOutflowsMinor),
    ),
  );
  const activeMonth = view.activeMonthPosition;
  const hasOutflows = view.summary.outflows.totalOutflowsMinor > 0;
  const periodLabel =
    preset === "7d"
      ? "Last 7 days"
      : preset === "30d"
        ? "Last 30 days"
        : preset === "month"
          ? "This month"
          : preset === "all"
            ? "All time"
            : "Your selected dates";

  return (
    <div className="animate-fade-up space-y-5 pb-3">
      <header className="flex items-end justify-between px-1 pt-1">
        <div>
          <p className="text-[12px] font-semibold text-[var(--text-secondary)]">
            A quick look at
          </p>
          <h2 className="text-[23px] leading-tight font-bold tracking-tight text-[var(--text-primary)]">
            Your shop
          </h2>
        </div>
        <p className="pb-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
          {view.summary.operatingDaysCount} day
          {view.summary.operatingDaysCount === 1 ? "" : "s"} counted
        </p>
      </header>

      <div className="space-y-3">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {RANGE_OPTIONS.map((option) => {
            const active = preset === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setPreset(option.id)}
                aria-pressed={active}
                className={`shrink-0 rounded-full px-3.5 py-2 text-[12px] font-bold transition active:scale-95 ${
                  active
                    ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                    : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        {preset === "custom" && (
          <div className="grid grid-cols-2 gap-3 rounded-[20px] bg-[var(--bg-subtle)] p-3">
            <label className="text-[10px] font-bold tracking-wide text-[var(--text-muted)] uppercase">
              From
              <input
                type="date"
                value={customFrom}
                onChange={(event) => setCustomFrom(event.target.value)}
                className="mt-1 block w-full bg-transparent text-[13px] font-bold text-[var(--text-primary)] outline-none"
              />
            </label>
            <label className="text-[10px] font-bold tracking-wide text-[var(--text-muted)] uppercase">
              To
              <input
                type="date"
                value={customTo}
                onChange={(event) => setCustomTo(event.target.value)}
                className="mt-1 block w-full bg-transparent text-[13px] font-bold text-[var(--text-primary)] outline-none"
              />
            </label>
          </div>
        )}
      </div>

      <section
        className="relative overflow-hidden rounded-[30px] bg-[#064e3b] p-5 text-white shadow-sm"
        aria-label={`${periodLabel} profit summary`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-14 h-52 w-52 rounded-full bg-emerald-300/15 blur-3xl"
        />
        <div className="relative">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[12px] font-semibold text-emerald-100/80">
                {periodLabel}
              </p>
              <h3 className="mt-1 text-[15px] font-semibold">
                Profit after spending
              </h3>
            </div>
            <span className="rounded-full bg-white/12 px-3 py-1.5 text-[12px] font-bold text-emerald-50">
              {view.summary.netMarginPct}% margin
            </span>
          </div>

          <p className="tabular-nums mt-3 text-[clamp(2rem,10vw,3rem)] leading-none font-bold tracking-tight">
            {money(view.summary.netProfitMinor)}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/15 pt-4">
            <div>
              <p className="text-[11px] font-medium text-emerald-100/75">
                Sales value
              </p>
              <p className="tabular-nums mt-1 text-[14px] font-bold">
                {money(view.summary.totalRevenueMinor)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-emerald-100/75">
                Money spent
              </p>
              <p className="tabular-nums mt-1 text-[14px] font-bold">
                {money(view.summary.outflows.totalOutflowsMinor)}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3" aria-label="Cash and spending">
        <div className="rounded-[24px] border border-[var(--border-dashed)] bg-[var(--bg-surface)] p-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-[13px] bg-[var(--green-soft)] text-[17px] font-bold text-[var(--green-primary)]">
            ₦
          </span>
          <p className="mt-3 text-[12px] font-semibold text-[var(--text-secondary)]">
            Cash left from sales
          </p>
          <p className="tabular-nums mt-1 text-[17px] font-bold tracking-tight text-[var(--text-primary)]">
            {money(view.summary.cashSurplusMinor)}
          </p>
        </div>

        <div className="rounded-[24px] border border-[var(--border-dashed)] bg-[var(--bg-surface)] p-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-[13px] bg-orange-500/10 text-[17px] font-bold text-orange-600 dark:text-orange-400">
            ↗
          </span>
          <p className="mt-3 text-[12px] font-semibold text-[var(--text-secondary)]">
            What you spent
          </p>
          <p className="tabular-nums mt-1 text-[17px] font-bold tracking-tight text-[var(--text-primary)]">
            {money(view.summary.outflows.totalOutflowsMinor)}
          </p>
        </div>
      </section>

      <section className="rounded-[26px] border border-[var(--border-dashed)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-[15px] font-bold text-[var(--text-primary)]">
              Your last market days
            </h3>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              Sales value compared with spending
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2.5 text-[10px] font-semibold text-[var(--text-secondary)]">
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

        {recentDays.length === 0 ? (
          <div className="py-6 text-center">
            <p className="text-[13px] text-[var(--text-secondary)]">
              Your first closeout will show up here.
            </p>
            <Link
              href="/closeout"
              className="mt-3 inline-flex h-10 items-center rounded-full bg-[var(--cta-bg)] px-4 text-[13px] font-bold text-[var(--cta-fg)]"
            >
              Close today
            </Link>
          </div>
        ) : (
          <>
            <div className="mt-5 flex items-end justify-between gap-2">
              {recentDays.map((day) => {
                const selected = inspectedDay?.closeoutDate === day.closeoutDate;
                const salesHeight =
                  day.totalRevenueMinor > 0
                    ? Math.max(
                        8,
                        (day.totalRevenueMinor / maxDayTotal) * 100,
                      )
                    : 0;
                const spentHeight =
                  day.outflows.totalOutflowsMinor > 0
                    ? Math.max(
                        8,
                        (day.outflows.totalOutflowsMinor / maxDayTotal) * 100,
                      )
                    : 0;

                return (
                  <button
                    key={day.closeoutDate}
                    type="button"
                    onClick={() => setSelectedDate(day.closeoutDate)}
                    aria-label={`View ${formatDayLabel(day.closeoutDate)}`}
                    aria-pressed={selected}
                    className={`flex min-w-0 flex-1 flex-col items-center gap-2 rounded-[18px] px-1 pb-1 pt-2 transition ${
                      selected ? "bg-[var(--bg-subtle)]" : ""
                    }`}
                  >
                    <span className="flex h-[76px] w-full items-end justify-center gap-1">
                      <span
                        className="w-3 rounded-t-full bg-[var(--green-primary)] transition-all"
                        style={{ height: `${salesHeight}%` }}
                      />
                      <span
                        className="w-3 rounded-t-full bg-orange-500 transition-all"
                        style={{ height: `${spentHeight}%` }}
                      />
                    </span>
                    <span className="text-[10px] font-bold text-[var(--text-muted)]">
                      {day.closeoutDate.slice(8)}
                    </span>
                  </button>
                );
              })}
            </div>

            {inspectedDay && (
              <div className="mt-3 flex items-center justify-between gap-3 border-t border-[var(--border-dashed)] pt-3">
                <div className="min-w-0">
                  <p className="text-[12px] font-bold text-[var(--text-primary)]">
                    {formatDayLabel(inspectedDay.closeoutDate)}
                  </p>
                  <p className="tabular-nums mt-1 truncate text-[11px] text-[var(--text-secondary)]">
                    Sales {money(inspectedDay.totalRevenueMinor)} · Spent{" "}
                    {money(inspectedDay.outflows.totalOutflowsMinor)}
                  </p>
                </div>
                <Link
                  href={`/closeout?date=${inspectedDay.closeoutDate}`}
                  className="shrink-0 rounded-full bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-primary)]"
                >
                  View day
                </Link>
              </div>
            )}
          </>
        )}
      </section>

      <section className="rounded-[26px] border border-[var(--border-dashed)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
              Customers still owe you
            </p>
            <p className="tabular-nums mt-1 text-[25px] leading-tight font-bold tracking-tight text-[var(--text-primary)]">
              {money(activeMonth?.cumulativeOutstandingCreditMinor ?? 0)}
            </p>
          </div>
          <Link
            href="/credits"
            className="shrink-0 rounded-full bg-[var(--cta-bg)] px-4 py-2 text-[12px] font-bold text-[var(--cta-fg)]"
          >
            View credit book
          </Link>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--border-dashed)] pt-3">
          <div>
            <p className="text-[10px] font-semibold text-[var(--text-muted)]">
              Given this month
            </p>
            <p className="tabular-nums mt-1 text-[13px] font-bold text-[var(--text-primary)]">
              {money(activeMonth?.creditGivenInMonthMinor ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-[var(--text-muted)]">
              Paid back this month
            </p>
            <p className="tabular-nums mt-1 text-[13px] font-bold text-[var(--green-primary)]">
              {money(activeMonth?.creditRepaidInMonthMinor ?? 0)}
            </p>
          </div>
        </div>

        {monthlyPositions.length > 1 && (
          <div className="mt-4 flex gap-2 overflow-x-auto border-t border-[var(--border-dashed)] pt-3">
            {monthlyPositions.map((position) => {
              const selected = activeMonth?.month === position.month;
              return (
                <button
                  key={position.month}
                  type="button"
                  onClick={() => setSelectedMonth(position.month)}
                  aria-pressed={selected}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold ${
                    selected
                      ? "bg-[var(--green-soft)] text-[var(--green-primary)]"
                      : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                  }`}
                >
                  {formatMonthLabel(position.month)}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-[24px] bg-[var(--bg-subtle)] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-[13px] font-bold text-[var(--text-primary)]">
              Where the spending went
            </h3>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              {hasOutflows
                ? "Your recorded outflows for this period"
                : "No spending recorded for this period"}
            </p>
          </div>
          <span className="tabular-nums text-[13px] font-bold text-[var(--text-primary)]">
            {money(view.summary.outflows.totalOutflowsMinor)}
          </span>
        </div>

        <div className="mt-4 h-3 overflow-hidden rounded-full bg-[var(--bg-canvas)]">
          {hasOutflows && (
            <div className="flex h-full w-full">
              <span
                className="h-full bg-[var(--green-primary)]"
                style={{ width: `${view.restockSharePct}%` }}
              />
              <span
                className="h-full bg-orange-500"
                style={{ width: `${view.otherSharePct}%` }}
              />
            </div>
          )}
        </div>

        <div className="mt-3 flex items-center justify-between gap-3 text-[11px]">
          <span className="flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-[var(--green-primary)]" />
            Restock · {view.restockSharePct}%
          </span>
          <span className="tabular-nums font-bold text-[var(--text-primary)]">
            {money(view.summary.outflows.restockMinor)}
          </span>
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 text-[11px]">
          <span className="flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-orange-500" />
            Other · {view.otherSharePct}%
          </span>
          <span className="tabular-nums font-bold text-[var(--text-primary)]">
            {money(view.summary.outflows.otherMinor)}
          </span>
        </div>
      </section>
    </div>
  );
}
