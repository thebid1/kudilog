"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  formatMinorCurrency,
  type CustomerCreditBalance,
  type DailyCloseoutInput,
} from "@/lib/accounting";
import { addCreditRepaymentForDate } from "@/lib/ledger/local-state";
import { RepaymentBottomSheet } from "./RepaymentBottomSheet";

interface CreditsPanelProps {
  activeDate: string;
  closeouts: DailyCloseoutInput[];
  customerLedger: CustomerCreditBalance[];
  onUpdateCloseouts: (nextCloseouts: DailyCloseoutInput[]) => void;
}

function splitNairaParts(amountMinor: number): {
  whole: string;
  fraction: string;
} {
  const formatted = formatMinorCurrency(amountMinor, "NGN", "en-NG");
  const dotIdx = formatted.lastIndexOf(".");
  if (dotIdx === -1) return { whole: formatted, fraction: "" };
  return { whole: formatted.slice(0, dotIdx), fraction: formatted.slice(dotIdx) };
}

export function CreditsPanel({
  activeDate,
  closeouts,
  customerLedger,
  onUpdateCloseouts,
}: CreditsPanelProps) {
  const [repayTarget, setRepayTarget] = useState<CustomerCreditBalance | null>(
    null,
  );

  const totalOutstandingMinor = useMemo(
    () =>
      customerLedger.reduce(
        (sum, c) => sum + Math.max(0, c.outstandingMinor),
        0,
      ),
    [customerLedger],
  );

  const totalParts = splitNairaParts(totalOutstandingMinor);

  return (
    <div className="animate-fade-up space-y-6">
      {/* Open Canvas Balance Section — matches Home layout in DESIGN.md */}
      <div>
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-[var(--text-secondary)]">
            Total Owed
          </span>
        </div>

        <p className="tabular-nums mt-1 text-[42px] leading-none font-bold tracking-tight">
          <span className="text-[var(--text-primary)]">{totalParts.whole}</span>
          <span className="text-[var(--text-muted)]">
            {totalParts.fraction}
          </span>
        </p>

        <div className="mt-5 flex flex-col items-center text-center">
          <p className="text-[15px] font-semibold text-[var(--text-primary)]">
            {customerLedger.length === 0
              ? "No customer credits yet"
              : `${customerLedger.filter((c) => c.outstandingMinor > 0).length} customer${
                  customerLedger.filter((c) => c.outstandingMinor > 0)
                    .length === 1
                    ? ""
                    : "s"
                } owing`}
          </p>
          <p className="mt-1 max-w-[260px] text-[13px] leading-snug text-[var(--text-secondary)]">
            Log credit anytime or record full and partial repayments.
          </p>
          <div className="mt-4 flex items-center justify-center gap-2.5">
            <Link
              href="/credits/history"
              className="inline-flex h-10 items-center rounded-full bg-[var(--bg-subtle)] px-4 text-[13px] font-bold text-[var(--text-primary)] transition active:scale-[0.96]"
            >
              History
            </Link>
            <Link
              href={`/credits/new?date=${encodeURIComponent(activeDate)}`}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--cta-bg)] px-5 text-[13px] font-semibold text-[var(--cta-fg)] transition active:scale-[0.96]"
            >
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[var(--cta-fg)] text-[11px] font-bold text-[var(--cta-bg)]">
                +
              </span>
              Log Credit
            </Link>
          </div>
        </div>
      </div>

      {/* Clean Open-Canvas Hairline Customer List */}
      {customerLedger.length > 0 && (
        <div className="divide-y divide-[var(--border-dashed)] border-t border-[var(--border-dashed)]">
          {customerLedger.map((customer) => {
            const owes = customer.outstandingMinor > 0;
            const initial = customer.customerName.charAt(0).toUpperCase();

            return (
              <div
                key={customer.customerKey}
                className="flex items-center justify-between gap-3 py-3.5"
              >
                <Link
                  href={`/credits/history?customer=${encodeURIComponent(customer.customerName)}`}
                  className="flex min-w-0 flex-1 items-center gap-3"
                >
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-sm font-bold ${
                      owes
                        ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                        : "bg-[var(--green-soft)] text-[var(--green-primary)]"
                    }`}
                  >
                    {initial}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold text-[var(--text-primary)]">
                      {customer.customerName}
                    </p>
                    <p className="tabular-nums text-[12px] text-[var(--text-secondary)]">
                      {owes
                        ? `Owes ${formatMinorCurrency(customer.outstandingMinor, "NGN", "en-NG")}`
                        : `Settled · ${formatMinorCurrency(customer.totalRepaidMinor, "NGN", "en-NG")}`}
                    </p>
                  </div>
                </Link>

                {owes ? (
                  <button
                    type="button"
                    onClick={() => setRepayTarget(customer)}
                    className="shrink-0 rounded-full bg-[var(--green-soft)] px-3.5 py-1.5 text-[12px] font-bold text-[var(--green-primary)] transition active:scale-95"
                  >
                    Repay
                  </button>
                ) : (
                  <span className="shrink-0 text-[12px] font-bold text-[var(--green-primary)]">
                    ✓
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Seamless Partial / Full Repayment Bottom Sheet */}
      {repayTarget && (
        <RepaymentBottomSheet
          customerName={repayTarget.customerName}
          outstandingMinor={repayTarget.outstandingMinor}
          onClose={() => setRepayTarget(null)}
          onConfirm={(payment) => {
            const next = addCreditRepaymentForDate(
              closeouts,
              activeDate,
              payment,
            );
            onUpdateCloseouts(next);
            setRepayTarget(null);
          }}
        />
      )}
    </div>
  );
}
