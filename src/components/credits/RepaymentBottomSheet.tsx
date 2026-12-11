"use client";

import { useMemo, useState } from "react";
import {
  formatMinorCurrency,
  majorToMinorUnits,
  type PaymentChannel,
} from "@/lib/accounting";

interface RepaymentBottomSheetProps {
  customerName: string;
  outstandingMinor: number;
  defaultChannel?: PaymentChannel;
  onConfirm: (payment: {
    customerName: string;
    amountMinor: number;
    paymentChannel: PaymentChannel;
  }) => void;
  onClose: () => void;
}

function minorToInputText(minor: number): string {
  if (minor <= 0) return "";
  return (minor / 100).toFixed(2).replace(/\.00$/, "");
}

function parsePositiveNaira(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  const minor = majorToMinorUnits(num);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

export function RepaymentBottomSheet({
  customerName,
  outstandingMinor,
  defaultChannel = "cash",
  onConfirm,
  onClose,
}: RepaymentBottomSheetProps) {
  const halfMinor = Math.max(100, Math.round(outstandingMinor / 2));

  const [amountText, setAmountText] = useState(() =>
    minorToInputText(outstandingMinor),
  );
  const [channel, setChannel] = useState<PaymentChannel>(defaultChannel);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const parsedMinor = useMemo(
    () => parsePositiveNaira(amountText),
    [amountText],
  );

  const remainingMinor =
    parsedMinor !== null ? outstandingMinor - parsedMinor : outstandingMinor;

  const isFullSelected = parsedMinor === outstandingMinor;
  const isHalfSelected = parsedMinor === halfMinor && halfMinor !== outstandingMinor;

  function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    e.stopPropagation();
    setErrorMsg(null);

    if (!parsedMinor) {
      setErrorMsg("Enter a payment amount greater than ₦0.");
      return;
    }

    onConfirm({
      customerName,
      amountMinor: parsedMinor,
      paymentChannel: channel,
    });
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 mx-auto flex max-w-[430px] items-end bg-black/25 p-3 backdrop-blur-md sm:my-4 sm:rounded-[36px]"
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full rounded-[30px] bg-[var(--bg-surface)] p-6 text-[var(--text-primary)] shadow-2xl"
      >
        {/* Top Header */}
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[12px] font-semibold text-[var(--text-secondary)]">
              Owes{" "}
              <span className="tabular-nums font-bold text-amber-600 dark:text-amber-400">
                {formatMinorCurrency(outstandingMinor, "NGN", "en-NG")}
              </span>
            </p>
            <h2 className="mt-0.5 text-[20px] leading-tight font-bold tracking-tight">
              {customerName}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close repayment sheet"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-xs font-bold text-[var(--text-secondary)] transition active:scale-90"
          >
            ✕
          </button>
        </div>

        {/* Clean Open-Canvas Naira Amount */}
        <div className="mt-6 border-b border-[var(--border-dashed)] pb-4 text-center">
          <div className="flex items-baseline justify-center gap-1">
            <span className="text-[24px] font-bold text-[var(--text-muted)]">
              ₦
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={amountText}
              onChange={(e) => {
                setErrorMsg(null);
                setAmountText(e.target.value);
              }}
              placeholder="0"
              autoFocus
              aria-label="Repayment amount"
              className="tabular-nums w-48 bg-transparent text-center text-[38px] leading-none font-bold tracking-tight text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]/40"
            />
          </div>

          <p className="mt-2 text-[12px] font-semibold">
            {parsedMinor === null ? (
              <span className="text-[var(--text-muted)]">
                Enter full or partial payment
              </span>
            ) : remainingMinor <= 0 ? (
              <span className="text-[var(--green-primary)]">
                {remainingMinor === 0
                  ? "Settled in full"
                  : `Overpaid by ${formatMinorCurrency(Math.abs(remainingMinor), "NGN", "en-NG")}`}
              </span>
            ) : (
              <span className="tabular-nums text-amber-600 dark:text-amber-400">
                {formatMinorCurrency(remainingMinor, "NGN", "en-NG")} left to
                carry over
              </span>
            )}
          </p>
        </div>

        {/* Quick Full / Half Chips + Cash / POS Channel */}
        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setAmountText(minorToInputText(outstandingMinor))}
              className={`rounded-full px-3.5 py-1.5 text-[12px] font-bold transition active:scale-95 ${
                isFullSelected
                  ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                  : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
              }`}
            >
              Full
            </button>
            {outstandingMinor >= 200 && (
              <button
                type="button"
                onClick={() => setAmountText(minorToInputText(halfMinor))}
                className={`rounded-full px-3.5 py-1.5 text-[12px] font-bold transition active:scale-95 ${
                  isHalfSelected
                    ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                    : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                }`}
              >
                Half
              </button>
            )}
          </div>

          <div className="flex rounded-full bg-[var(--bg-subtle)] p-0.5">
            <button
              type="button"
              onClick={() => setChannel("cash")}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                channel === "cash"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Cash
            </button>
            <button
              type="button"
              onClick={() => setChannel("pos")}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                channel === "pos"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              POS
            </button>
          </div>
        </div>

        {errorMsg && (
          <p
            role="alert"
            className="mt-3 rounded-2xl bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-600 dark:text-red-400"
          >
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          className="mt-5 h-13 w-full rounded-full bg-[var(--cta-bg)] text-[14px] font-bold text-[var(--cta-fg)] transition active:scale-[0.98]"
        >
          Record Payment
        </button>
      </form>
    </div>
  );
}
