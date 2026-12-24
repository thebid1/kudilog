"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { formatMinorCurrency, majorToMinorUnits } from "@/lib/accounting";
import {
  getLocalLedgerServerSnapshot,
  getLocalLedgerSnapshot,
  getPreviousCloseBalance,
  getTodayCalendarDate,
  saveLocalLedgerState,
  saveOpeningBalanceForDate,
  subscribeLocalLedgerState,
} from "@/lib/ledger/local-state";

interface OpenDayPageClientProps {
  initialDate?: string;
}

function minorToInputText(minor: number | null | undefined): string {
  if (minor === null || minor === undefined) return "";
  return (minor / 100).toFixed(2).replace(/\.00$/, "");
}

function parseOptionalNaira(raw: string): number {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return NaN;
  return majorToMinorUnits(num);
}

export function OpenDayPageClient({ initialDate }: OpenDayPageClientProps) {
  const router = useRouter();
  const localState = useSyncExternalStore(
    subscribeLocalLedgerState,
    getLocalLedgerSnapshot,
    getLocalLedgerServerSnapshot,
  );

  const isDark = localState.theme === "dark";
  const closeouts = localState.closeouts;
  const resolvedInitialDate = initialDate || getTodayCalendarDate();
  const initialEntry = closeouts.find(
    (c) => c.closeoutDate === resolvedInitialDate,
  );

  const [openDate, setOpenDate] = useState(resolvedInitialDate);
  const [openingCashText, setOpeningCashText] = useState(
    minorToInputText(initialEntry?.openingCashMinor),
  );
  const [openingPosText, setOpeningPosText] = useState(
    minorToInputText(initialEntry?.openingPosMinor),
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previousClose = useMemo(
    () => getPreviousCloseBalance(closeouts, openDate),
    [closeouts, openDate],
  );

  function handleDateChange(nextDate: string) {
    setOpenDate(nextDate);
    setErrorMsg(null);
    const match = closeouts.find((c) => c.closeoutDate === nextDate);
    setOpeningCashText(minorToInputText(match?.openingCashMinor));
    setOpeningPosText(minorToInputText(match?.openingPosMinor));
  }

  function handleUsePreviousClose() {
    if (!previousClose) return;
    setErrorMsg(null);
    setOpeningCashText(minorToInputText(previousClose.closingCashMinor));
    setOpeningPosText(minorToInputText(previousClose.closingPosMinor));
  }

  const openingLiquidMinor = useMemo(() => {
    const cash = parseOptionalNaira(openingCashText);
    const pos = parseOptionalNaira(openingPosText);
    return (
      (Number.isSafeInteger(cash) ? cash : 0) +
      (Number.isSafeInteger(pos) ? pos : 0)
    );
  }, [openingCashText, openingPosText]);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);

    const cashMinor = parseOptionalNaira(openingCashText);
    const posMinor = parseOptionalNaira(openingPosText);

    if (!Number.isSafeInteger(cashMinor) || !Number.isSafeInteger(posMinor)) {
      setErrorMsg("Opening cash and POS must be valid non-negative numbers.");
      return;
    }

    saveLocalLedgerState({
      ...localState,
      closeouts: saveOpeningBalanceForDate(closeouts, {
        closeoutDate: openDate,
        openingCashMinor: cashMinor,
        openingPosMinor: posMinor,
      }),
    });
    router.push("/");
  }

  return (
    <div className={isDark ? "dark" : ""}>
      <div className="h-[100dvh] overflow-hidden bg-[var(--bg-outer)] transition-colors duration-200 sm:py-4">
        <form
          onSubmit={handleSubmit}
          className="relative mx-auto flex h-full max-w-[430px] flex-col justify-between overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] sm:h-[calc(100dvh-2rem)] sm:rounded-[36px] sm:shadow-2xl"
          style={{
            backgroundImage:
              "radial-gradient(120% 38% at 50% 0%, rgba(16, 185, 129, 0.28) 0%, rgba(16, 185, 129, 0.06) 55%, rgba(16, 185, 129, 0) 100%)",
          }}
        >
          {/* Minimal Top Bar */}
          <header className="flex shrink-0 items-center justify-between px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-3">
            <Link
              href="/"
              aria-label="Back to home"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/10 text-sm font-bold text-[var(--text-primary)] transition active:scale-90 dark:bg-white/15"
            >
              ←
            </Link>

            <input
              type="date"
              value={openDate}
              onChange={(e) => handleDateChange(e.target.value)}
              aria-label="Opening date"
              className="rounded-full bg-[var(--bg-subtle)] px-3.5 py-1.5 text-[13px] font-bold text-[var(--text-primary)] outline-none"
            />

            <Link
              href={`/closeout?date=${openDate}`}
              className="rounded-full px-2.5 py-1 text-[12px] font-bold text-[var(--green-primary)] transition active:scale-95"
            >
              Close →
            </Link>
          </header>

          {/* Main Open-Canvas Content */}
          <div className="min-h-0 flex-1 space-y-8 overflow-y-auto overscroll-contain px-6 py-6">
            <section className="animate-fade-up space-y-5">
              <div>
                <p className="text-[13px] font-semibold text-[var(--text-secondary)]">
                  Start-of-day count
                </p>
                <h1 className="mt-0.5 text-[28px] leading-tight font-bold tracking-tight">
                  Open your day
                </h1>
              </div>

              {/* 1-Tap Use Previous Day Close Button */}
              {previousClose ? (
                <button
                  type="button"
                  onClick={handleUsePreviousClose}
                  className="flex w-full items-center justify-between rounded-[22px] border border-dashed border-[var(--border-dashed)] bg-[var(--bg-surface)] px-4 py-3.5 text-left transition active:scale-[0.98]"
                >
                  <div>
                    <p className="text-[13px] font-bold text-[var(--text-primary)]">
                      Use previous day&apos;s close
                    </p>
                    <p className="tabular-nums mt-0.5 text-[12px] text-[var(--text-secondary)]">
                      {previousClose.closeoutDate} · Cash{" "}
                      {formatMinorCurrency(
                        previousClose.closingCashMinor,
                        "NGN",
                        "en-NG",
                      )}{" "}
                      · POS{" "}
                      {formatMinorCurrency(
                        previousClose.closingPosMinor,
                        "NGN",
                        "en-NG",
                      )}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[var(--green-soft)] px-3 py-1 text-[11px] font-bold text-[var(--green-primary)]">
                    Use
                  </span>
                </button>
              ) : (
                <p className="text-[13px] text-[var(--text-secondary)]">
                  Enter the cash at hand and POS balance you&apos;re starting
                  today with.
                </p>
              )}

              {/* Side-by-Side Opening Cash & Opening POS */}
              <div className="grid grid-cols-2 gap-6 border-b border-[var(--border-dashed)] pb-6">
                <div>
                  <label
                    htmlFor="opening-cash"
                    className="block text-[12px] font-semibold text-[var(--text-secondary)]"
                  >
                    Opening Cash
                  </label>
                  <div className="mt-1.5 flex items-baseline gap-1">
                    <span className="text-[22px] font-bold text-[var(--text-muted)]">
                      ₦
                    </span>
                    <input
                      id="opening-cash"
                      type="text"
                      inputMode="decimal"
                      value={openingCashText}
                      onChange={(e) => setOpeningCashText(e.target.value)}
                      placeholder="0"
                      autoFocus
                      className="tabular-nums w-full bg-transparent text-[32px] leading-none font-bold tracking-tight text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]/50"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="opening-pos"
                    className="block text-[12px] font-semibold text-[var(--text-secondary)]"
                  >
                    Opening POS
                  </label>
                  <div className="mt-1.5 flex items-baseline gap-1">
                    <span className="text-[22px] font-bold text-[var(--text-muted)]">
                      ₦
                    </span>
                    <input
                      id="opening-pos"
                      type="text"
                      inputMode="decimal"
                      value={openingPosText}
                      onChange={(e) => setOpeningPosText(e.target.value)}
                      placeholder="0"
                      className="tabular-nums w-full bg-transparent text-[32px] leading-none font-bold tracking-tight text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]/50"
                    />
                  </div>
                </div>
              </div>
            </section>

            {errorMsg && (
              <p
                role="alert"
                className="rounded-2xl bg-red-500/10 px-4 py-2.5 text-xs font-semibold text-red-600 dark:text-red-400"
              >
                {errorMsg}
              </p>
            )}
          </div>

          {/* Sticky Bottom Opening Liquid + CTA */}
          <footer className="sticky bottom-0 border-t border-[var(--border-dashed)] bg-[var(--bg-canvas)]/95 px-6 pt-3 pb-[max(1.1rem,env(safe-area-inset-bottom))] backdrop-blur-md">
            <div className="mb-3 flex items-center justify-between text-[12px]">
              <span className="text-[var(--text-secondary)]">
                Opening Liquid
              </span>
              <span className="tabular-nums text-[13px] font-bold text-[var(--green-primary)]">
                {formatMinorCurrency(openingLiquidMinor, "NGN", "en-NG")}
              </span>
            </div>

            <button
              type="submit"
              className="h-14 w-full rounded-full bg-[var(--cta-bg)] text-[15px] font-bold text-[var(--cta-fg)] shadow-sm transition active:scale-[0.98]"
            >
              Save Opening Balance
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
