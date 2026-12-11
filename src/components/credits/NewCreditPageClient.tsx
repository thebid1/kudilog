"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  calculateCustomerCreditLedger,
  formatMinorCurrency,
  majorToMinorUnits,
  type CreditType,
  type PaymentChannel,
} from "@/lib/accounting";
import {
  addCreditGivenForDate,
  addCreditRepaymentForDate,
  getLocalLedgerServerSnapshot,
  getLocalLedgerSnapshot,
  getTodayCalendarDate,
  saveLocalLedgerState,
  subscribeLocalLedgerState,
} from "@/lib/ledger/local-state";

interface NewCreditPageClientProps {
  initialDate?: string;
  initialCustomer?: string;
  initialMode?: string;
}

function parsePositiveNaira(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  const minor = majorToMinorUnits(num);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

export function NewCreditPageClient({
  initialDate,
  initialCustomer,
  initialMode,
}: NewCreditPageClientProps) {
  const router = useRouter();
  const localState = useSyncExternalStore(
    subscribeLocalLedgerState,
    getLocalLedgerSnapshot,
    getLocalLedgerServerSnapshot,
  );

  const isDark = localState.theme === "dark";
  const closeouts = localState.closeouts;
  const customerLedger = useMemo(
    () => calculateCustomerCreditLedger(closeouts),
    [closeouts],
  );

  const [mode, setMode] = useState<"credit" | "repayment">(
    initialMode === "repayment" ? "repayment" : "credit",
  );
  const [entryDate, setEntryDate] = useState(
    initialDate || getTodayCalendarDate(),
  );
  const [amountText, setAmountText] = useState("");
  const [customerName, setCustomerName] = useState(initialCustomer ?? "");
  const [creditType, setCreditType] = useState<CreditType>("goods_on_credit");
  const [paymentChannel, setPaymentChannel] = useState<PaymentChannel>("cash");
  const [note, setNote] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);

    const minor = parsePositiveNaira(amountText);
    if (!minor) {
      setErrorMsg("Enter an amount greater than ₦0.");
      return;
    }

    const trimmedName = customerName.trim();
    if (!trimmedName) {
      setErrorMsg("Enter a customer name.");
      return;
    }

    const nextCloseouts =
      mode === "credit"
        ? addCreditGivenForDate(closeouts, entryDate, {
            customerName: trimmedName,
            creditType,
            amountMinor: minor,
            note: note.trim() || undefined,
          })
        : addCreditRepaymentForDate(closeouts, entryDate, {
            customerName: trimmedName,
            amountMinor: minor,
            paymentChannel,
            note: note.trim() || undefined,
          });

    saveLocalLedgerState({
      ...localState,
      closeouts: nextCloseouts,
    });

    router.push("/credits");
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
          <header className="flex items-center justify-between px-6 pt-5 pb-3">
            <Link
              href="/credits"
              aria-label="Back to credits"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/10 text-sm font-bold text-[var(--text-primary)] transition active:scale-90 dark:bg-white/15"
            >
              ←
            </Link>

            <input
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              aria-label="Entry date"
              className="rounded-full bg-[var(--bg-subtle)] px-3.5 py-1.5 text-[13px] font-bold text-[var(--text-primary)] outline-none"
            />

            <Link
              href="/credits/history"
              className="rounded-full px-2.5 py-1 text-[12px] font-bold text-[var(--green-primary)]"
            >
              History
            </Link>
          </header>

          {/* Open Canvas Entry */}
          <div className="min-h-0 flex-1 space-y-7 overflow-y-auto overscroll-contain px-6 py-6">
            <div className="flex justify-center">
              <div className="grid grid-cols-2 rounded-full bg-[var(--bg-subtle)] p-1">
                <button
                  type="button"
                  onClick={() => setMode("credit")}
                  className={`rounded-full px-5 py-2 text-[13px] font-bold transition ${
                    mode === "credit"
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  Give Credit
                </button>
                <button
                  type="button"
                  onClick={() => setMode("repayment")}
                  className={`rounded-full px-5 py-2 text-[13px] font-bold transition ${
                    mode === "repayment"
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  Log Repaid
                </button>
              </div>
            </div>

            {/* Huge Open-Canvas Naira Input */}
            <div className="text-center">
              <p className="text-[12px] font-semibold text-[var(--text-secondary)]">
                {mode === "credit" ? "Credit Amount" : "Repayment Amount"}
              </p>
              <div className="mt-2 flex items-baseline justify-center gap-1.5">
                <span className="text-[28px] font-bold text-[var(--text-muted)]">
                  ₦
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={amountText}
                  onChange={(e) => setAmountText(e.target.value)}
                  placeholder="0"
                  autoFocus
                  className="tabular-nums w-48 bg-transparent text-center text-[44px] leading-none font-bold tracking-tight text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]/40"
                />
              </div>
            </div>

            {/* Customer Name Pill + Quick Picks */}
            <div className="space-y-3">
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Customer name"
                className="h-14 w-full rounded-full border border-[var(--border-dashed)] bg-[var(--bg-surface)] px-5 text-[15px] font-semibold text-[var(--text-primary)] outline-none transition focus:border-[var(--green-primary)]"
              />

              {customerLedger.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {customerLedger.slice(0, 6).map((c) => (
                    <button
                      key={c.customerKey}
                      type="button"
                      onClick={() => {
                        setCustomerName(c.customerName);
                        if (mode === "repayment" && c.outstandingMinor > 0) {
                          setAmountText(
                            (c.outstandingMinor / 100)
                              .toFixed(2)
                              .replace(/\.00$/, ""),
                          );
                        }
                      }}
                      className="rounded-full bg-[var(--bg-subtle)] px-3 py-1.5 text-[12px] font-semibold text-[var(--text-secondary)] transition active:scale-95"
                    >
                      {c.customerName}
                      {c.outstandingMinor > 0 && (
                        <span className="tabular-nums ml-1.5 text-amber-600 dark:text-amber-400">
                          {formatMinorCurrency(
                            c.outstandingMinor,
                            "NGN",
                            "en-NG",
                          )}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {/* Type / Channel Pills */}
              {mode === "credit" ? (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setCreditType("goods_on_credit")}
                    className={`h-11 rounded-full text-[13px] font-bold transition active:scale-95 ${
                      creditType === "goods_on_credit"
                        ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "border border-[var(--border-dashed)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                    }`}
                  >
                    Goods on Credit
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreditType("cash_loan")}
                    className={`h-11 rounded-full text-[13px] font-bold transition active:scale-95 ${
                      creditType === "cash_loan"
                        ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "border border-[var(--border-dashed)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                    }`}
                  >
                    Cash Loan
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setPaymentChannel("cash")}
                    className={`h-11 rounded-full text-[13px] font-bold transition active:scale-95 ${
                      paymentChannel === "cash"
                        ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "border border-[var(--border-dashed)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                    }`}
                  >
                    Paid Cash
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentChannel("pos")}
                    className={`h-11 rounded-full text-[13px] font-bold transition active:scale-95 ${
                      paymentChannel === "pos"
                        ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "border border-[var(--border-dashed)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                    }`}
                  >
                    Paid POS
                  </button>
                </div>
              )}

              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Note (optional)"
                maxLength={200}
                className="h-12 w-full rounded-full border border-[var(--border-dashed)] bg-[var(--bg-surface)] px-5 text-[14px] font-medium text-[var(--text-primary)] outline-none transition focus:border-[var(--green-primary)]"
              />
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="rounded-2xl bg-red-500/10 px-4 py-2.5 text-xs font-semibold text-red-600 dark:text-red-400"
              >
                {errorMsg}
              </p>
            )}
          </div>

          {/* Sticky Bottom Submit */}
          <footer className="sticky bottom-0 px-6 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <button
              type="submit"
              className="h-14 w-full rounded-full bg-[var(--cta-bg)] text-[15px] font-bold text-[var(--cta-fg)] shadow-sm transition active:scale-[0.98]"
            >
              {mode === "credit" ? "Save Credit" : "Save Repayment"}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
