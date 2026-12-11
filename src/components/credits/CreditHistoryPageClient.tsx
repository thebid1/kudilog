"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  calculateCustomerCreditLedger,
  formatMinorCurrency,
  majorToMinorUnits,
  normalizeCustomerKey,
  type CreditType,
  type PaymentChannel,
} from "@/lib/accounting";
import {
  deleteCreditGivenInDate,
  deleteCreditRepaymentInDate,
  getLocalLedgerServerSnapshot,
  getLocalLedgerSnapshot,
  saveLocalLedgerState,
  subscribeLocalLedgerState,
  updateCreditGivenInDate,
  updateCreditRepaymentInDate,
} from "@/lib/ledger/local-state";

interface CreditHistoryPageClientProps {
  initialCustomer?: string;
}

type HistoryItem =
  | {
      kind: "credit";
      date: string;
      index: number;
      customerName: string;
      customerKey: string;
      amountMinor: number;
      creditType: CreditType;
      note?: string | null;
    }
  | {
      kind: "repayment";
      date: string;
      index: number;
      customerName: string;
      customerKey: string;
      amountMinor: number;
      paymentChannel: PaymentChannel;
      note?: string | null;
    };

function parsePositiveNaira(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  const minor = majorToMinorUnits(num);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

function minorToEditString(minor: number): string {
  return (minor / 100).toFixed(2).replace(/\.00$/, "");
}

export function CreditHistoryPageClient({
  initialCustomer,
}: CreditHistoryPageClientProps) {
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

  const [customerFilter, setCustomerFilter] = useState<string>(
    initialCustomer ? normalizeCustomerKey(initialCustomer) : "all",
  );
  const [kindFilter, setKindFilter] = useState<"all" | "credit" | "repayment">(
    "all",
  );
  const [editingRow, setEditingRow] = useState<{
    kind: "credit" | "repayment";
    date: string;
    index: number;
    customerName: string;
    amountText: string;
    creditType: CreditType;
    paymentChannel: PaymentChannel;
  } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const allItems = useMemo((): HistoryItem[] => {
    const items: HistoryItem[] = [];
    for (const day of closeouts) {
      day.creditsGiven.forEach((c, index) => {
        items.push({
          kind: "credit",
          date: day.closeoutDate,
          index,
          customerName: c.customerName,
          customerKey: normalizeCustomerKey(c.customerName),
          amountMinor: c.amountMinor,
          creditType: c.creditType,
          note: c.note,
        });
      });

      day.creditRepayments.forEach((r, index) => {
        items.push({
          kind: "repayment",
          date: day.closeoutDate,
          index,
          customerName: r.customerName,
          customerKey: normalizeCustomerKey(r.customerName),
          amountMinor: r.amountMinor,
          paymentChannel: r.paymentChannel ?? "cash",
          note: r.note,
        });
      });
    }
    return items.sort((a, b) => b.date.localeCompare(a.date));
  }, [closeouts]);

  const filteredItems = useMemo(
    () =>
      allItems.filter((item) => {
        if (customerFilter !== "all" && item.customerKey !== customerFilter) {
          return false;
        }
        if (kindFilter !== "all" && item.kind !== kindFilter) {
          return false;
        }
        return true;
      }),
    [allItems, customerFilter, kindFilter],
  );

  const selectedSummary = useMemo(
    () =>
      customerFilter === "all"
        ? null
        : (customerLedger.find((c) => c.customerKey === customerFilter) ??
          null),
    [customerFilter, customerLedger],
  );

  function handleSaveEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingRow) return;
    setEditError(null);

    const trimmedName = editingRow.customerName.trim();
    const minor = parsePositiveNaira(editingRow.amountText);
    if (!trimmedName || !minor) {
      setEditError("Enter a valid customer name and amount greater than ₦0.");
      return;
    }

    const nextCloseouts =
      editingRow.kind === "credit"
        ? updateCreditGivenInDate(
            closeouts,
            editingRow.date,
            editingRow.index,
            {
              customerName: trimmedName,
              creditType: editingRow.creditType,
              amountMinor: minor,
            },
          )
        : updateCreditRepaymentInDate(
            closeouts,
            editingRow.date,
            editingRow.index,
            {
              customerName: trimmedName,
              amountMinor: minor,
              paymentChannel: editingRow.paymentChannel,
            },
          );

    saveLocalLedgerState({ ...localState, closeouts: nextCloseouts });
    setEditingRow(null);
  }

  function handleDelete(row: HistoryItem) {
    const nextCloseouts =
      row.kind === "credit"
        ? deleteCreditGivenInDate(closeouts, row.date, row.index)
        : deleteCreditRepaymentInDate(closeouts, row.date, row.index);
    saveLocalLedgerState({ ...localState, closeouts: nextCloseouts });
    if (
      editingRow &&
      editingRow.kind === row.kind &&
      editingRow.date === row.date &&
      editingRow.index === row.index
    ) {
      setEditingRow(null);
    }
  }

  return (
    <div className={isDark ? "dark" : ""}>
      <div className="h-[100dvh] overflow-hidden bg-[var(--bg-outer)] transition-colors duration-200 sm:py-4">
        <div className="relative mx-auto flex h-full max-w-[430px] flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] sm:h-[calc(100dvh-2rem)] sm:rounded-[36px] sm:shadow-2xl">
          {/* Header */}
          <header className="flex items-center justify-between px-6 pt-5 pb-3">
            <Link
              href="/credits"
              aria-label="Back to credits"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-sm font-bold text-[var(--text-primary)] transition active:scale-90"
            >
              ←
            </Link>
            <h1 className="text-[17px] font-bold tracking-tight">
              Credit History
            </h1>
            <Link
              href={
                selectedSummary
                  ? `/credits/new?customer=${encodeURIComponent(selectedSummary.customerName)}`
                  : "/credits/new"
              }
              className="rounded-full bg-[var(--cta-bg)] px-3.5 py-1.5 text-[12px] font-bold text-[var(--cta-fg)] transition active:scale-95"
            >
              + Add
            </Link>
          </header>

          {/* Filters */}
          <div className="space-y-3 border-b border-[var(--border-dashed)] px-6 pb-4">
            {selectedSummary && (
              <div className="flex items-center justify-between rounded-2xl bg-[var(--bg-subtle)] px-4 py-3">
                <div>
                  <p className="text-[14px] font-bold">
                    {selectedSummary.customerName}
                  </p>
                  <p className="tabular-nums text-[12px] text-[var(--text-secondary)]">
                    Total{" "}
                    {formatMinorCurrency(
                      selectedSummary.totalCreditMinor,
                      "NGN",
                      "en-NG",
                    )}{" "}
                    · Paid{" "}
                    {formatMinorCurrency(
                      selectedSummary.totalRepaidMinor,
                      "NGN",
                      "en-NG",
                    )}
                  </p>
                </div>
                <span
                  className={`tabular-nums rounded-full px-3 py-1 text-xs font-bold ${
                    selectedSummary.outstandingMinor > 0
                      ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                      : "bg-[var(--green-soft)] text-[var(--green-primary)]"
                  }`}
                >
                  {selectedSummary.outstandingMinor > 0
                    ? `Owes ${formatMinorCurrency(selectedSummary.outstandingMinor, "NGN", "en-NG")}`
                    : "Settled"}
                </span>
              </div>
            )}

            <div className="flex gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCustomerFilter("all")}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  customerFilter === "all"
                    ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                    : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                }`}
              >
                All Customers
              </button>
              {customerLedger.map((c) => (
                <button
                  key={c.customerKey}
                  type="button"
                  onClick={() => setCustomerFilter(c.customerKey)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    customerFilter === c.customerKey
                      ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                      : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                  }`}
                >
                  {c.customerName}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 rounded-full bg-[var(--bg-subtle)] p-1">
              {(["all", "credit", "repayment"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setKindFilter(kind)}
                  className={`h-8 rounded-full text-xs font-bold capitalize transition ${
                    kindFilter === kind
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  {kind === "all"
                    ? "All"
                    : kind === "credit"
                      ? "Credits"
                      : "Repaid"}
                </button>
              ))}
            </div>
          </div>

          {/* Chronological Timeline List */}
          <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-3 pb-10">
            {filteredItems.length === 0 ? (
              <p className="py-12 text-center text-sm text-[var(--text-muted)]">
                No credit or repayment entries found.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-dashed)]">
                {filteredItems.map((row) => {
                  const isEditingThis =
                    editingRow &&
                    editingRow.kind === row.kind &&
                    editingRow.date === row.date &&
                    editingRow.index === row.index;

                  if (isEditingThis && editingRow) {
                    return (
                      <form
                        key={`${row.kind}-${row.date}-${row.index}`}
                        onSubmit={handleSaveEdit}
                        className="space-y-2.5 py-3.5"
                      >
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={editingRow.customerName}
                            onChange={(e) =>
                              setEditingRow({
                                ...editingRow,
                                customerName: e.target.value,
                              })
                            }
                            className="h-10 min-w-0 flex-1 rounded-full border border-[var(--border-dashed)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold outline-none"
                          />
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editingRow.amountText}
                            onChange={(e) =>
                              setEditingRow({
                                ...editingRow,
                                amountText: e.target.value,
                              })
                            }
                            className="tabular-nums h-10 w-28 rounded-full border border-[var(--border-dashed)] bg-[var(--bg-surface)] px-3.5 text-xs font-bold outline-none"
                          />
                        </div>

                        {editError && (
                          <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                            {editError}
                          </p>
                        )}

                        <div className="flex items-center justify-between gap-2">
                          {editingRow.kind === "credit" ? (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingRow({
                                  ...editingRow,
                                  creditType:
                                    editingRow.creditType === "goods_on_credit"
                                      ? "cash_loan"
                                      : "goods_on_credit",
                                })
                              }
                              className="rounded-full bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-bold"
                            >
                              {editingRow.creditType === "goods_on_credit"
                                ? "Goods on Credit"
                                : "Cash Loan"}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingRow({
                                  ...editingRow,
                                  paymentChannel:
                                    editingRow.paymentChannel === "cash"
                                      ? "pos"
                                      : "cash",
                                })
                              }
                              className="rounded-full bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-bold"
                            >
                              Paid{" "}
                              {editingRow.paymentChannel === "cash"
                                ? "Cash"
                                : "POS"}
                            </button>
                          )}

                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingRow(null)}
                              className="rounded-full bg-[var(--bg-subtle)] px-3.5 py-1.5 text-xs font-bold text-[var(--text-secondary)]"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              className="rounded-full bg-[var(--green-primary)] px-4 py-1.5 text-xs font-bold text-white"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={`${row.kind}-${row.date}-${row.index}`}
                      className="flex items-center justify-between py-3.5"
                    >
                      <div>
                        <p className="text-[15px] font-bold text-[var(--text-primary)]">
                          {row.customerName}
                        </p>
                        <p className="text-[12px] text-[var(--text-secondary)]">
                          {row.date} ·{" "}
                          {row.kind === "credit"
                            ? row.creditType === "goods_on_credit"
                              ? "Goods on Credit"
                              : "Cash Loan"
                            : `Repaid (${row.paymentChannel.toUpperCase()})`}
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <span
                          className={`tabular-nums text-[14px] font-bold ${
                            row.kind === "repayment"
                              ? "text-[var(--green-primary)]"
                              : "text-[var(--text-primary)]"
                          }`}
                        >
                          {row.kind === "repayment" ? "+" : ""}
                          {formatMinorCurrency(row.amountMinor, "NGN", "en-NG")}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditError(null);
                            setEditingRow({
                              kind: row.kind,
                              date: row.date,
                              index: row.index,
                              customerName: row.customerName,
                              amountText: minorToEditString(row.amountMinor),
                              creditType:
                                row.kind === "credit"
                                  ? row.creditType
                                  : "goods_on_credit",
                              paymentChannel:
                                row.kind === "repayment"
                                  ? row.paymentChannel
                                  : "cash",
                            });
                          }}
                          className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-secondary)]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(row)}
                          aria-label="Delete entry"
                          className="text-xs font-bold text-[var(--text-muted)] hover:text-red-500"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
