"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { AnalyticsPanel } from "@/components/analytics/AnalyticsPanel";
import { CreditsPanel } from "@/components/credits/CreditsPanel";
import {
  calculateCustomerCreditLedger,
  calculateLedgerTimeline,
  calculateMonthlyCashVsCredit,
  formatMinorCurrency,
  type DailyCloseoutInput,
} from "@/lib/accounting";
import {
  getLocalLedgerServerSnapshot,
  getLocalLedgerSnapshot,
  getPreviousCloseBalance,
  getTodayCalendarDate,
  saveLocalLedgerState,
  subscribeLocalLedgerState,
  type ShopProfile,
} from "@/lib/ledger/local-state";
import { SplashScreen } from "./SplashScreen";

type AppTab = "home" | "analytics" | "credits";

const SPLASH_SEEN_KEY = "kudilog_splash_seen_v1";
const SPLASH_SEEN_EVENT = "kudilog:splash-seen";

function subscribeToSplashState(onChange: () => void) {
  window.addEventListener(SPLASH_SEEN_EVENT, onChange);
  return () => window.removeEventListener(SPLASH_SEEN_EVENT, onChange);
}

function getSplashSnapshot(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.sessionStorage.getItem(SPLASH_SEEN_KEY) !== "1";
  } catch {
    return false;
  }
}

function getServerSplashSnapshot(): boolean {
  return true;
}

function splitNairaParts(amountMinor: number): {
  whole: string;
  fraction: string;
} {
  const formatted = formatMinorCurrency(amountMinor, "NGN", "en-NG");
  const dotIdx = formatted.lastIndexOf(".");
  if (dotIdx === -1) {
    return { whole: formatted, fraction: "" };
  }
  return {
    whole: formatted.slice(0, dotIdx),
    fraction: formatted.slice(dotIdx),
  };
}

const DEFAULT_SHOP_PROFILE: ShopProfile = {
  businessName: "Your shop",
  businessType: "provisions_retail",
  openingTime: "8:00 AM",
  closingTime: "8:00 PM",
  openingReminderEnabled: false,
  closingReminderEnabled: false,
  onboardingCompleted: false,
};

interface AppShellProps {
  initialTab?: AppTab;
}

export function AppShell({
  initialTab = "home",
}: AppShellProps = {}) {
  const router = useRouter();
  const localState = useSyncExternalStore(
    subscribeLocalLedgerState,
    getLocalLedgerSnapshot,
    getLocalLedgerServerSnapshot,
  );

  const profile = localState.profile ?? DEFAULT_SHOP_PROFILE;
  const closeouts = localState.closeouts;
  const isDark = localState.theme === "dark";

  const showSplash = useSyncExternalStore(
    subscribeToSplashState,
    getSplashSnapshot,
    getServerSplashSnapshot,
  );
  const [showFabMenu, setShowFabMenu] = useState(false);
  const [showPromoBanner, setShowPromoBanner] = useState(true);
  const [activeTab, setActiveTab] = useState<AppTab>(initialTab);

  const handleFinishSplash = useCallback(() => {
    try {
      window.sessionStorage.setItem(SPLASH_SEEN_KEY, "1");
    } catch {
      // Session storage is optional; the splash can still be dismissed in memory.
    }
    window.dispatchEvent(new Event(SPLASH_SEEN_EVENT));
  }, []);

  function toggleTheme() {
    saveLocalLedgerState({
      ...localState,
      theme: isDark ? "light" : "dark",
    });
  }

  const timeline = useMemo(() => calculateLedgerTimeline(closeouts), [closeouts]);
  const operatingDays = useMemo(
    () => timeline.filter((day) => !day.isBaseline),
    [timeline],
  );
  const closedOperatingDays = useMemo(
    () => operatingDays.filter((day) => day.isDayClosed),
    [operatingDays],
  );
  const latestDay = timeline.at(-1) ?? null;
  const latestClosedDay = closedOperatingDays.at(-1) ?? null;
  const monthly = useMemo(
    () => calculateMonthlyCashVsCredit(timeline),
    [timeline],
  );
  const latestMonth = monthly.at(-1) ?? null;
  const customerLedger = useMemo(
    () => calculateCustomerCreditLedger(closeouts),
    [closeouts],
  );

  function selectTab(nextTab: AppTab) {
    setActiveTab(nextTab);
    if (typeof window !== "undefined") {
      const targetPath =
        nextTab === "home" ? "/" : nextTab === "analytics" ? "/analytics" : "/credits";
      if (window.location.pathname !== targetPath) {
        window.history.replaceState(null, "", targetPath);
      }
    }
  }

  const balanceParts = splitNairaParts(latestDay?.closingLiquidMinor ?? 0);

  function handleSaveCloseouts(nextCloseouts: DailyCloseoutInput[]) {
    saveLocalLedgerState({ ...localState, closeouts: nextCloseouts });
  }

  const todayDate = getTodayCalendarDate();
  const todayMetrics = useMemo(
    () => timeline.find((d) => d.closeoutDate === todayDate) ?? null,
    [timeline, todayDate],
  );
  const priorCloseForToday = useMemo(
    () => getPreviousCloseBalance(closeouts, todayDate),
    [closeouts, todayDate],
  );

  const displayLiquidMinor = latestDay
    ? latestDay.closingLiquidMinor
    : (priorCloseForToday?.closingCashMinor ?? 0) +
      (priorCloseForToday?.closingPosMinor ?? 0);
  const displayCashMinor = latestDay
    ? latestDay.closingCashMinor
    : (priorCloseForToday?.closingCashMinor ?? 0);
  const displayPosMinor = latestDay
    ? latestDay.closingPosMinor
    : (priorCloseForToday?.closingPosMinor ?? 0);

  const activeBalanceParts = splitNairaParts(displayLiquidMinor);
  void balanceParts;

  const recentOperatingDays = useMemo(
    () => [...operatingDays].reverse().slice(0, 5),
    [operatingDays],
  );

  return (
    <div className={isDark ? "dark" : ""}>
      <div className="h-[100dvh] overflow-hidden bg-[var(--bg-outer)] transition-colors duration-200 sm:py-4">
        <div className="relative mx-auto flex h-full max-w-[430px] flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] sm:h-[calc(100dvh-2rem)] sm:rounded-[36px] sm:shadow-2xl">
          {showSplash && <SplashScreen onFinish={handleFinishSplash} />}

          <>
              {/* Top Minimal Header */}
              <header className="flex shrink-0 items-center justify-between px-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-2">
                <div>
                  <h1 className="text-[22px] font-bold tracking-tight text-[var(--text-primary)]">
                    {activeTab === "home"
                      ? profile.businessName
                      : activeTab === "analytics"
                        ? "Analytics"
                        : "Credits"}
                  </h1>
                  {activeTab === "home" && (
                    <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                      Opens {profile.openingTime ?? "8:00 AM"} · Closes{" "}
                      {profile.closingTime}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label="Toggle light or dark mode"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition active:scale-90"
                  >
                    {isDark ? (
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="12" r="4" />
                        <path d="M12 2v2" />
                        <path d="M12 20v2" />
                        <path d="m4.93 4.93 1.41 1.41" />
                        <path d="m17.66 17.66 1.41 1.41" />
                        <path d="M2 12h2" />
                        <path d="M20 12h2" />
                        <path d="m6.34 17.66-1.41 1.41" />
                        <path d="m19.07 4.93-1.41 1.41" />
                      </svg>
                    ) : (
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                      </svg>
                    )}
                  </button>
                  <Link
                    href="/settings"
                    aria-label="Shop settings"
                    title="Shop settings"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition active:scale-90"
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  </Link>
                </div>
              </header>

              {/* Main Canvas Content */}
              <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-4 pb-24">
                {activeTab === "home" && (
                  <div className="animate-fade-up space-y-6">
                    {/* Open Canvas Balance Section */}
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-semibold text-[var(--text-secondary)]">
                          Total Liquid
                        </span>
                        {latestClosedDay && (
                          <span className="rounded-md bg-[var(--green-soft)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--green-primary)]">
                            {latestClosedDay.netMarginPct >= 0 ? "+" : ""}
                            {latestClosedDay.netMarginPct}%
                          </span>
                        )}
                      </div>

                      <p className="tabular-nums mt-1 text-[42px] leading-none font-bold tracking-tight">
                        <span className="text-[var(--text-primary)]">
                          {activeBalanceParts.whole}
                        </span>
                        <span className="text-[var(--text-muted)]">
                          {activeBalanceParts.fraction}
                        </span>
                      </p>

                      <div className="mt-5 flex flex-col items-center text-center">
                        <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                          {todayMetrics && !todayMetrics.isDayClosed
                            ? `Opened today at ${formatMinorCurrency(
                                todayMetrics.openingLiquidMinor,
                                "NGN",
                                "en-NG",
                              )}`
                            : latestClosedDay
                              ? `Latest net profit ${
                                  latestClosedDay.netProfitMinor >= 0 ? "+" : ""
                                }${formatMinorCurrency(
                                  latestClosedDay.netProfitMinor,
                                  "NGN",
                                  "en-NG",
                                )}`
                              : "Ready for today's count"}
                        </p>
                        <p className="mt-1 max-w-[260px] text-[13px] leading-snug text-[var(--text-secondary)]">
                          {todayMetrics && !todayMetrics.isDayClosed
                            ? "Finish evening count when you wrap up."
                            : "Open morning balance, then close out at night."}
                        </p>
                        <div className="mt-4 flex items-center justify-center gap-2.5">
                          <Link
                            href={`/open?date=${todayDate}`}
                            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-4 text-[13px] font-bold text-[var(--text-primary)] transition active:scale-[0.96]"
                          >
                            Open Day
                          </Link>
                          <Link
                            href={`/closeout?date=${todayDate}`}
                            className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--cta-bg)] px-5 text-[13px] font-semibold text-[var(--cta-fg)] transition active:scale-[0.96]"
                          >
                            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[var(--cta-fg)] text-[11px] font-bold text-[var(--cta-bg)]">
                              +
                            </span>
                            Close Day
                          </Link>
                        </div>
                      </div>
                    </div>

                    {/* 2x2 Dashed Bento Grid */}
                    <div className="grid grid-cols-2 gap-3.5">
                      <BentoTile
                        iconBg="#059669"
                        icon="₦"
                        title="Cash"
                        subtitle={formatMinorCurrency(
                          displayCashMinor,
                          "NGN",
                          "en-NG",
                        )}
                        onClick={() =>
                          router.push(`/closeout?date=${todayDate}`)
                        }
                      />
                      <BentoTile
                        iconBg="#0D9488"
                        icon="▤"
                        title="POS"
                        subtitle={formatMinorCurrency(
                          displayPosMinor,
                          "NGN",
                          "en-NG",
                        )}
                        onClick={() =>
                          router.push(`/closeout?date=${todayDate}`)
                        }
                      />
                      <BentoTile
                        iconBg="#EA580C"
                        icon="↗"
                        title="Money Spent"
                        subtitle={`${formatMinorCurrency(
                          latestDay?.outflows.totalOutflowsMinor ?? 0,
                          "NGN",
                          "en-NG",
                        )} spent`}
                        onClick={() => selectTab("analytics")}
                      />
                      <BentoTile
                        iconBg="#7C3AED"
                        icon="◔"
                        title="Analytics"
                        subtitle={`${latestMonth?.netMarginPct ?? 0}% net margin`}
                        onClick={() => selectTab("analytics")}
                      />
                    </div>

                    {/* Recent Closeouts (Tap any day to edit) */}
                    {recentOperatingDays.length > 0 && (
                      <section className="space-y-2.5">
                        <div className="flex items-center justify-between px-1">
                          <h2 className="text-[13px] font-bold text-[var(--text-secondary)]">
                            Recent Closeouts
                          </h2>
                          <span className="text-[11px] font-medium text-[var(--text-muted)]">
                            Tap to edit
                          </span>
                        </div>
                        <div className="space-y-2">
                          {recentOperatingDays.map((day) => (
                            <Link
                              key={day.closeoutDate}
                              href={
                                day.isDayClosed
                                  ? `/closeout?date=${day.closeoutDate}`
                                  : `/open?date=${day.closeoutDate}`
                              }
                              className="flex w-full items-center justify-between rounded-[20px] border border-dashed border-[var(--border-dashed)] bg-[var(--bg-surface)] px-4 py-3 text-left transition active:scale-[0.98]"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <p className="text-[14px] font-bold text-[var(--text-primary)]">
                                    {day.closeoutDate}
                                  </p>
                                  {!day.isDayClosed && (
                                    <span className="rounded-full bg-[var(--green-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--green-primary)]">
                                      Open
                                    </span>
                                  )}
                                </div>
                                <p className="tabular-nums text-[12px] text-[var(--text-secondary)]">
                                  {day.isDayClosed
                                    ? `Sales ${formatMinorCurrency(
                                        day.totalRevenueMinor,
                                        "NGN",
                                        "en-NG",
                                      )} · Spent ${formatMinorCurrency(
                                        day.outflows.totalOutflowsMinor,
                                        "NGN",
                                        "en-NG",
                                      )}`
                                    : `Opened at ${formatMinorCurrency(
                                        day.openingLiquidMinor,
                                        "NGN",
                                        "en-NG",
                                      )}`}
                                </p>
                              </div>
                              {day.isDayClosed ? (
                                <span
                                  className={`tabular-nums text-[13px] font-bold ${
                                    day.netProfitMinor >= 0
                                      ? "text-[var(--green-primary)]"
                                      : "text-red-600 dark:text-red-400"
                                  }`}
                                >
                                  {day.netProfitMinor >= 0 ? "+" : ""}
                                  {formatMinorCurrency(
                                    day.netProfitMinor,
                                    "NGN",
                                    "en-NG",
                                  )}
                                </span>
                              ) : (
                                <span className="text-[12px] font-bold text-[var(--text-secondary)]">
                                  Edit →
                                </span>
                              )}
                            </Link>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Slim Bottom Prompt Banner */}
                    {showPromoBanner && (
                      <div className="flex items-center justify-between rounded-[22px] border border-[var(--border-dashed)] bg-[var(--bg-surface)] px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-sm font-bold text-[var(--green-bright)]">
                            ✦
                          </span>
                          <div>
                            <p className="text-[14px] font-bold text-[var(--text-primary)]">
                              Ask Kudilog AI
                            </p>
                            <p className="text-[12px] font-semibold text-[var(--text-secondary)]">
                              Coming soon
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowPromoBanner(false)}
                            aria-label="Dismiss AI prompt"
                            className="text-xs font-bold text-[var(--text-muted)]"
                          >
                            ✕
                          </button>
                          <div className="flex items-center gap-1">
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--green-primary)]" />
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--border-dashed)]" />
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--border-dashed)]" />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === "analytics" && (
                  <AnalyticsPanel
                    timeline={timeline}
                    monthlyPositions={monthly}
                  />
                )}

                {activeTab === "credits" && (
                  <CreditsPanel
                    activeDate={todayDate}
                    closeouts={closeouts}
                    customerLedger={customerLedger}
                    onUpdateCloseouts={handleSaveCloseouts}
                  />
                )}
              </main>

              {/* Minimal Bottom Bar + Floating + FAB */}
              <footer className="sticky bottom-0 z-20 flex items-center justify-between bg-[var(--bg-canvas)]/90 px-6 pt-3 pb-[max(0.5rem,calc(env(safe-area-inset-bottom)_-_0.5rem))] backdrop-blur-md">
                <div className="flex items-center gap-7">
                  <BottomIconBtn
                    active={activeTab === "home"}
                    label="Home"
                    onClick={() => selectTab("home")}
                    icon="home"
                  />
                  <BottomIconBtn
                    active={activeTab === "analytics"}
                    label="Analytics"
                    onClick={() => selectTab("analytics")}
                    icon="analytics"
                  />
                  <BottomIconBtn
                    active={activeTab === "credits"}
                    label="Credits"
                    onClick={() => selectTab("credits")}
                    icon="credits"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setShowFabMenu(true)}
                  aria-label="Open or close day"
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--cta-bg)] text-2xl font-light text-[var(--cta-fg)] shadow-lg transition active:scale-90"
                >
                  +
                </button>
              </footer>
          </>

          {/* Compact Bottom Action Sheet for + FAB (Open Day vs Close Day) */}
          {showFabMenu && (
            <div
              onClick={() => setShowFabMenu(false)}
              className="fixed inset-0 z-40 mx-auto flex max-w-[430px] items-end bg-black/25 p-3 backdrop-blur-xs sm:my-4 sm:rounded-[36px]"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="animate-sheet-up w-full space-y-2.5 rounded-[28px] bg-[var(--bg-surface)] p-5 shadow-2xl"
              >
                <div className="flex items-center justify-between pb-1">
                  <span className="text-xs font-bold tracking-wide text-[var(--text-muted)] uppercase">
                    Daily Count
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowFabMenu(false)}
                    aria-label="Close options"
                    className="text-sm font-bold text-[var(--text-muted)]"
                  >
                    ✕
                  </button>
                </div>

                <Link
                  href={`/open?date=${todayDate}`}
                  onClick={() => setShowFabMenu(false)}
                  className="flex w-full items-center justify-between rounded-[20px] border border-dashed border-[var(--border-dashed)] bg-[var(--bg-canvas)] px-4 py-3.5 transition active:scale-[0.98]"
                >
                  <div>
                    <p className="text-[15px] font-bold text-[var(--text-primary)]">
                      Open Day
                    </p>
                    <p className="text-[12px] text-[var(--text-secondary)]">
                      Start-of-day Cash &amp; POS or copy prior close
                    </p>
                  </div>
                  <span className="rounded-full bg-[var(--green-soft)] px-2.5 py-1 text-xs font-bold text-[var(--green-primary)]">
                    →
                  </span>
                </Link>

                <Link
                  href={`/closeout?date=${todayDate}`}
                  onClick={() => setShowFabMenu(false)}
                  className="flex w-full items-center justify-between rounded-[20px] bg-[var(--cta-bg)] px-4 py-3.5 text-[var(--cta-fg)] transition active:scale-[0.98]"
                >
                  <div>
                    <p className="text-[15px] font-bold">Close Day</p>
                    <p className="text-[12px] opacity-80">
                      End-of-day balances, spending &amp; profit
                    </p>
                  </div>
                  <span className="text-sm font-bold">→</span>
                </Link>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}

function BentoTile({
  iconBg,
  icon,
  title,
  subtitle,
  onClick,
}: {
  iconBg: string;
  icon: string;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-start rounded-[24px] border border-dashed border-[var(--border-dashed)] bg-[var(--bg-surface)] p-4 text-left transition active:scale-[0.97]"
    >
      <span
        className="flex h-9 w-9 items-center justify-center rounded-xl text-sm font-bold text-white shadow-xs"
        style={{ backgroundColor: iconBg }}
      >
        {icon}
      </span>
      <span className="mt-5 text-[16px] font-semibold tracking-tight text-[var(--text-primary)]">
        {title}
      </span>
      <span className="tabular-nums mt-0.5 text-[13px] font-medium text-[var(--text-secondary)]">
        {subtitle}
      </span>
    </button>
  );
}

function BottomIconBtn({
  active,
  label,
  onClick,
  icon,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  icon: AppTab;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`p-1.5 transition active:scale-90 ${
        active
          ? "text-[var(--text-primary)]"
          : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
      }`}
    >
      {icon === "home" && (
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill={active ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />
        </svg>
      )}
      {icon === "analytics" && (
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 19h16" />
          <path d="M7 15v-4" />
          <path d="M12 15V7" />
          <path d="M17 15v-6" />
        </svg>
      )}
      {icon === "credits" && (
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      )}
    </button>
  );
}
