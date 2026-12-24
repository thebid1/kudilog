"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { RepaymentBottomSheet } from "@/components/credits/RepaymentBottomSheet";
import {
  calculateCustomerCreditLedger,
  calculateDailyCloseout,
  DailyCloseoutInputSchema,
  formatMinorCurrency,
  majorToMinorUnits,
  type CreditGivenItem,
  type CreditRepaymentItem,
  type CreditType,
  type CustomerCreditBalance,
  type DailyCloseoutInput,
  type OutflowItem,
  type OutflowTag,
  type PaymentChannel,
} from "@/lib/accounting";
import {
  deleteCloseoutByDate,
  getLocalLedgerServerSnapshot,
  getLocalLedgerSnapshot,
  getTodayCalendarDate,
  saveLocalLedgerState,
  subscribeLocalLedgerState,
  upsertCloseoutInList,
} from "@/lib/ledger/local-state";

interface CloseoutPageClientProps {
  initialDate?: string;
  initialRepayCustomer?: string;
}

function minorToInputText(minor: number | undefined): string {
  if (!minor) return "";
  return (minor / 100).toFixed(2).replace(/\.00$/, "");
}

function parseOptionalNaira(raw: string): number {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return NaN;
  return majorToMinorUnits(num);
}

const OUTFLOW_TAGS: Array<{ id: OutflowTag; label: string }> = [
  { id: "restock", label: "Restock" },
  { id: "other", label: "Other" },
];

export function CloseoutPageClient({
  initialDate,
  initialRepayCustomer,
}: CloseoutPageClientProps) {
  const router = useRouter();
  const localState = useSyncExternalStore(
    subscribeLocalLedgerState,
    getLocalLedgerSnapshot,
    getLocalLedgerServerSnapshot,
  );

  const isDark = localState.theme === "dark";
  const closeouts = localState.closeouts;
  const resolvedInitialDate = initialDate || getTodayCalendarDate();

  const knownCustomerNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const day of closeouts) {
      for (const c of day.creditsGiven) {
        names.set(c.customerName.trim().toLowerCase(), c.customerName.trim());
      }
      for (const r of day.creditRepayments) {
        names.set(r.customerName.trim().toLowerCase(), r.customerName.trim());
      }
    }
    return [...names.values()];
  }, [closeouts]);

  const initialEntry = closeouts.find(
    (c) => c.closeoutDate === resolvedInitialDate,
  );

  const [closeoutDate, setCloseoutDate] = useState(resolvedInitialDate);
  const [closingCashText, setClosingCashText] = useState(
    initialEntry?.isDayClosed === false
      ? ""
      : minorToInputText(initialEntry?.closingCashMinor),
  );
  const [closingPosText, setClosingPosText] = useState(
    initialEntry?.isDayClosed === false
      ? ""
      : minorToInputText(initialEntry?.closingPosMinor),
  );
  const [outflows, setOutflows] = useState<OutflowItem[]>(
    initialEntry?.outflows ?? [],
  );
  const [creditsGiven, setCreditsGiven] = useState<CreditGivenItem[]>(
    initialEntry?.creditsGiven ?? [],
  );
  const [creditRepayments, setCreditRepayments] = useState<
    CreditRepaymentItem[]
  >(initialEntry?.creditRepayments ?? []);

  const [outflowTag, setOutflowTag] = useState<OutflowTag>("restock");
  const [outflowAmountText, setOutflowAmountText] = useState("");
  const [outflowNote, setOutflowNote] = useState("");

  const [creditMode, setCreditMode] = useState<"given" | "repaid">(
    initialRepayCustomer ? "repaid" : "given",
  );
  const [customerName, setCustomerName] = useState(initialRepayCustomer ?? "");
  const [creditAmountText, setCreditAmountText] = useState("");
  const [creditType, setCreditType] = useState<CreditType>("goods_on_credit");
  const [repaymentChannel, setRepaymentChannel] =
    useState<PaymentChannel>("cash");
  const [repaySheetCustomer, setRepaySheetCustomer] =
    useState<CustomerCreditBalance | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const editingExisting = useMemo(
    () =>
      closeouts.some(
        (c) => c.closeoutDate === closeoutDate && c.isDayClosed !== false,
      ),
    [closeouts, closeoutDate],
  );

  const currentEntryForDate = useMemo(
    () => closeouts.find((c) => c.closeoutDate === closeoutDate),
    [closeouts, closeoutDate],
  );

  function handleDateChange(nextDate: string) {
    setCloseoutDate(nextDate);
    setErrorMsg(null);
    const match = closeouts.find((c) => c.closeoutDate === nextDate);
    setClosingCashText(
      match?.isDayClosed === false
        ? ""
        : minorToInputText(match?.closingCashMinor),
    );
    setClosingPosText(
      match?.isDayClosed === false
        ? ""
        : minorToInputText(match?.closingPosMinor),
    );
    setOutflows(match?.outflows ?? []);
    setCreditsGiven(match?.creditsGiven ?? []);
    setCreditRepayments(match?.creditRepayments ?? []);
  }

  function handleAddOutflow() {
    setErrorMsg(null);
    const minor = parseOptionalNaira(outflowAmountText);
    if (!Number.isSafeInteger(minor) || minor <= 0) {
      setErrorMsg("Enter an outflow amount greater than ₦0.");
      return;
    }
    setOutflows((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        amountMinor: minor,
        tag: outflowTag,
        note: outflowNote.trim() || undefined,
      },
    ]);
    setOutflowAmountText("");
    setOutflowNote("");
  }

  function handleAddCreditOrRepayment() {
    setErrorMsg(null);
    const trimmedName = customerName.trim();
    if (!trimmedName) {
      setErrorMsg("Enter a customer name.");
      return;
    }
    const minor = parseOptionalNaira(creditAmountText);
    if (!Number.isSafeInteger(minor) || minor <= 0) {
      setErrorMsg("Enter a credit or repayment amount greater than ₦0.");
      return;
    }

    if (creditMode === "given") {
      setCreditsGiven((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          customerName: trimmedName,
          creditType,
          amountMinor: minor,
        },
      ]);
    } else {
      setCreditRepayments((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          customerName: trimmedName,
          amountMinor: minor,
          paymentChannel: repaymentChannel,
        },
      ]);
    }

    setCustomerName("");
    setCreditAmountText("");
  }

  const previousDay = useMemo(() => {
    const prior = closeouts
      .filter((c) => c.closeoutDate < closeoutDate)
      .sort((a, b) => a.closeoutDate.localeCompare(b.closeoutDate));
    const last = prior.at(-1);
    return last
      ? {
          closingCashMinor: last.closingCashMinor,
          closingPosMinor: last.closingPosMinor,
        }
      : null;
  }, [closeouts, closeoutDate]);

  const owingCustomers = useMemo(() => {
    const combined: DailyCloseoutInput[] = [
      ...closeouts.filter((c) => c.closeoutDate !== closeoutDate),
      {
        closeoutDate,
        closingCashMinor: 0,
        closingPosMinor: 0,
        outflows: [],
        creditsGiven,
        creditRepayments,
      },
    ];
    return calculateCustomerCreditLedger(combined).filter(
      (c) => c.outstandingMinor > 0,
    );
  }, [closeouts, closeoutDate, creditsGiven, creditRepayments]);

  const liveMetrics = useMemo(() => {
    const cashMinor = parseOptionalNaira(closingCashText);
    const posMinor = parseOptionalNaira(closingPosText);

    const pendingOutflowMinor = parseOptionalNaira(outflowAmountText);
    const effectiveOutflows: OutflowItem[] =
      outflowAmountText.trim() &&
      Number.isSafeInteger(pendingOutflowMinor) &&
      pendingOutflowMinor > 0
        ? [
            ...outflows,
            {
              amountMinor: pendingOutflowMinor,
              tag: outflowTag,
              note: outflowNote.trim() || undefined,
            },
          ]
        : outflows;

    const pendingCreditMinor = parseOptionalNaira(creditAmountText);
    const hasPendingCredit =
      Boolean(customerName.trim()) &&
      Boolean(creditAmountText.trim()) &&
      Number.isSafeInteger(pendingCreditMinor) &&
      pendingCreditMinor > 0;

    const effectiveCreditsGiven: CreditGivenItem[] =
      hasPendingCredit && creditMode === "given"
        ? [
            ...creditsGiven,
            {
              customerName: customerName.trim(),
              creditType,
              amountMinor: pendingCreditMinor,
            },
          ]
        : creditsGiven;

    const effectiveRepayments: CreditRepaymentItem[] =
      hasPendingCredit && creditMode === "repaid"
        ? [
            ...creditRepayments,
            {
              customerName: customerName.trim(),
              amountMinor: pendingCreditMinor,
              paymentChannel: repaymentChannel,
            },
          ]
        : creditRepayments;

    return calculateDailyCloseout(
      {
        closeoutDate,
        closingCashMinor: Number.isSafeInteger(cashMinor) ? cashMinor : 0,
        closingPosMinor: Number.isSafeInteger(posMinor) ? posMinor : 0,
        openingCashMinor: currentEntryForDate?.openingCashMinor,
        openingPosMinor: currentEntryForDate?.openingPosMinor,
        isDayClosed: true,
        outflows: effectiveOutflows,
        creditsGiven: effectiveCreditsGiven,
        creditRepayments: effectiveRepayments,
      },
      previousDay,
    );
  }, [
    closeoutDate,
    closingCashText,
    closingPosText,
    currentEntryForDate,
    outflows,
    outflowAmountText,
    outflowTag,
    outflowNote,
    creditsGiven,
    creditRepayments,
    creditMode,
    customerName,
    creditAmountText,
    creditType,
    repaymentChannel,
    previousDay,
  ]);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);

    const cashMinor = parseOptionalNaira(closingCashText);
    const posMinor = parseOptionalNaira(closingPosText);

    if (!Number.isSafeInteger(cashMinor) || !Number.isSafeInteger(posMinor)) {
      setErrorMsg("Closing cash and POS must be valid non-negative numbers.");
      return;
    }

    // Auto-commit pending typed outflow if user didn't click + first
    const finalOutflows = [...outflows];
    if (outflowAmountText.trim()) {
      const minor = parseOptionalNaira(outflowAmountText);
      if (!Number.isSafeInteger(minor) || minor <= 0) {
        setErrorMsg("Enter an outflow amount greater than ₦0 or clear it.");
        return;
      }
      finalOutflows.push({
        id: crypto.randomUUID(),
        amountMinor: minor,
        tag: outflowTag,
        note: outflowNote.trim() || undefined,
      });
    }

    // Auto-commit pending typed credit/repayment if user didn't click + first
    const finalCreditsGiven = [...creditsGiven];
    const finalCreditRepayments = [...creditRepayments];
    const hasName = Boolean(customerName.trim());
    const hasAmount = Boolean(creditAmountText.trim());
    if (hasName !== hasAmount) {
      setErrorMsg(
        "Enter both customer name and amount for the pending credit/repayment, or clear it.",
      );
      return;
    }
    if (hasName && hasAmount) {
      const minor = parseOptionalNaira(creditAmountText);
      if (!Number.isSafeInteger(minor) || minor <= 0) {
        setErrorMsg(
          "Enter a credit or repayment amount greater than ₦0 or clear it.",
        );
        return;
      }
      if (creditMode === "given") {
        finalCreditsGiven.push({
          id: crypto.randomUUID(),
          customerName: customerName.trim(),
          creditType,
          amountMinor: minor,
        });
      } else {
        finalCreditRepayments.push({
          id: crypto.randomUUID(),
          customerName: customerName.trim(),
          amountMinor: minor,
          paymentChannel: repaymentChannel,
        });
      }
    }

    const candidate: DailyCloseoutInput = {
      closeoutDate,
      closingCashMinor: cashMinor,
      closingPosMinor: posMinor,
      openingCashMinor: currentEntryForDate?.openingCashMinor,
      openingPosMinor: currentEntryForDate?.openingPosMinor,
      isBaseline: false,
      isDayClosed: true,
      outflows: finalOutflows,
      creditsGiven: finalCreditsGiven,
      creditRepayments: finalCreditRepayments,
    };

    const parsed = DailyCloseoutInputSchema.safeParse(candidate);
    if (!parsed.success) {
      setErrorMsg(
        parsed.error.issues[0]?.message ?? "Please check your closeout fields.",
      );
      return;
    }

    saveLocalLedgerState({
      ...localState,
      closeouts: upsertCloseoutInList(closeouts, parsed.data),
    });
    router.push("/");
  }

  function handleDelete() {
    saveLocalLedgerState({
      ...localState,
      closeouts: deleteCloseoutByDate(closeouts, closeoutDate),
    });
    router.push("/");
  }

  return (
    <div className={isDark ? "dark" : ""}>
      <div className="h-[100dvh] overflow-hidden bg-[var(--bg-outer)] transition-colors duration-200 sm:py-4">
        <form
          onSubmit={handleSubmit}
          className="relative mx-auto flex h-full max-w-[430px] flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] sm:h-[calc(100dvh-2rem)] sm:rounded-[36px] sm:shadow-2xl"
          style={{
            backgroundImage:
              "radial-gradient(120% 34% at 50% 0%, rgba(16, 185, 129, 0.22) 0%, rgba(16, 185, 129, 0.05) 55%, rgba(16, 185, 129, 0) 100%)",
          }}
        >
          {/* Minimal Navigation Bar */}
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
              value={closeoutDate}
              onChange={(e) => handleDateChange(e.target.value)}
              aria-label="Closeout date"
              className="rounded-full bg-[var(--bg-subtle)] px-3.5 py-1.5 text-[13px] font-bold text-[var(--text-primary)] outline-none"
            />

            {editingExisting ? (
              <button
                type="button"
                onClick={handleDelete}
                className="rounded-full px-2.5 py-1 text-[12px] font-bold text-red-600 transition active:scale-95 dark:text-red-400"
              >
                Delete
              </button>
            ) : (
              <span className="w-9" />
            )}
          </header>

          {/* Scrollable Open-Canvas Entry Flow */}
          <div className="min-h-0 flex-1 space-y-8 overflow-y-auto overscroll-contain px-6 pt-4 pb-10">
            {/* Title + Hero Liquid Figures (Directly on Canvas) */}
            <section className="animate-fade-up space-y-5">
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-[13px] font-semibold text-[var(--text-secondary)]">
                    {editingExisting ? "Editing saved day" : "End-of-day count"}
                  </p>
                  <h1 className="mt-0.5 text-[28px] leading-tight font-bold tracking-tight">
                    Close your day
                  </h1>
                </div>

                <Link
                  href={`/open?date=${closeoutDate}`}
                  className="rounded-full bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-secondary)] transition active:scale-95"
                >
                  Open:{" "}
                  <span className="tabular-nums text-[var(--text-primary)]">
                    {formatMinorCurrency(
                      liveMetrics.openingLiquidMinor,
                      "NGN",
                      "en-NG",
                    )}
                  </span>
                </Link>
              </div>

              <div className="space-y-4 border-b border-[var(--border-dashed)] pb-6">
                <div className="grid grid-cols-2 gap-6">
                  <div>
                    <label
                      htmlFor="closing-cash"
                      className="block text-[12px] font-semibold text-[var(--text-secondary)]"
                    >
                      Closing Cash
                    </label>
                    <div className="mt-1.5 flex items-baseline gap-1">
                      <span className="text-[22px] font-bold text-[var(--text-muted)]">
                        ₦
                      </span>
                      <input
                        id="closing-cash"
                        type="text"
                        inputMode="decimal"
                        value={closingCashText}
                        onChange={(e) => setClosingCashText(e.target.value)}
                        placeholder="0"
                        autoFocus
                        className="tabular-nums w-full bg-transparent text-[32px] leading-none font-bold tracking-tight text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]/50"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="closing-pos"
                      className="block text-[12px] font-semibold text-[var(--text-secondary)]"
                    >
                      Closing POS
                    </label>
                    <div className="mt-1.5 flex items-baseline gap-1">
                      <span className="text-[22px] font-bold text-[var(--text-muted)]">
                        ₦
                      </span>
                      <input
                        id="closing-pos"
                        type="text"
                        inputMode="decimal"
                        value={closingPosText}
                        onChange={(e) => setClosingPosText(e.target.value)}
                        placeholder="0"
                        className="tabular-nums w-full bg-transparent text-[32px] leading-none font-bold tracking-tight text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]/50"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-2xl bg-[var(--bg-subtle)] px-4 py-2.5 text-[13px]">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    Total Liquid (Cash + POS)
                  </span>
                  <span className="tabular-nums font-bold text-[var(--text-primary)]">
                    {formatMinorCurrency(
                      liveMetrics.closingLiquidMinor,
                      "NGN",
                      "en-NG",
                    )}
                  </span>
                </div>
              </div>
            </section>

            {/* Money Spent (Outflows) */}
            <section className="space-y-3.5 border-b border-[var(--border-dashed)] pb-7">
              <div className="flex items-baseline justify-between">
                <h2 className="text-[17px] font-bold tracking-tight">
                  Money Spent
                </h2>
                <span className="tabular-nums text-[13px] font-bold text-[var(--text-secondary)]">
                  {formatMinorCurrency(
                    liveMetrics.outflows.totalOutflowsMinor,
                    "NGN",
                    "en-NG",
                  )}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {OUTFLOW_TAGS.map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => setOutflowTag(tag.id)}
                    className={`rounded-full px-3.5 py-1.5 text-[12px] font-bold transition active:scale-95 ${
                      outflowTag === tag.id
                        ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {tag.label}
                  </button>
                ))}
              </div>

              <div className="flex h-12 items-center rounded-full border border-[var(--border-dashed)] bg-[var(--bg-surface)] pr-1.5 pl-4 transition focus-within:border-[var(--green-primary)]">
                <span className="mr-1 text-sm font-bold text-[var(--text-muted)]">
                  ₦
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={outflowAmountText}
                  onChange={(e) => setOutflowAmountText(e.target.value)}
                  placeholder="Amount"
                  className="tabular-nums w-24 bg-transparent text-[14px] font-semibold outline-none placeholder:text-[var(--text-muted)]"
                />
                <span className="mx-2 h-4 w-px bg-[var(--border-dashed)]" />
                <input
                  type="text"
                  value={outflowNote}
                  onChange={(e) => setOutflowNote(e.target.value)}
                  placeholder="Note"
                  className="min-w-0 flex-1 bg-transparent text-[14px] font-medium outline-none placeholder:text-[var(--text-muted)]"
                />
                <button
                  type="button"
                  onClick={handleAddOutflow}
                  aria-label="Add outflow"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--green-primary)] text-base font-bold text-white transition active:scale-90"
                >
                  +
                </button>
              </div>

              {outflows.length > 0 && (
                <div className="divide-y divide-[var(--border-dashed)] pt-1">
                  {outflows.map((item, idx) => (
                    <div
                      key={item.id ?? `${item.tag}-${idx}`}
                      className="flex items-center justify-between py-2.5 text-[13px]"
                    >
                      <span className="font-medium text-[var(--text-primary)]">
                        {OUTFLOW_TAGS.find((t) => t.id === item.tag)?.label}
                        {item.note ? (
                          <span className="text-[var(--text-secondary)]">
                            {" "}
                            · {item.note}
                          </span>
                        ) : null}
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="tabular-nums font-bold">
                          {formatMinorCurrency(
                            item.amountMinor,
                            "NGN",
                            "en-NG",
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setOutflows((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          aria-label="Remove outflow"
                          className="text-xs font-bold text-[var(--text-muted)] hover:text-red-500"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Credit Given & Repayments */}
            <section className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[17px] font-bold tracking-tight">
                  Credit &amp; Repayments
                </h2>
                <div className="flex rounded-full bg-[var(--bg-subtle)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setCreditMode("given")}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                      creditMode === "given"
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    Given
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreditMode("repaid")}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                      creditMode === "repaid"
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    Repaid
                  </button>
                </div>
              </div>

              {creditMode === "repaid" && owingCustomers.length > 0 && (
                <div className="divide-y divide-[var(--border-dashed)] border-y border-[var(--border-dashed)]">
                  {owingCustomers.map((customer) => (
                    <div
                      key={customer.customerKey}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                          {customer.customerName}
                        </p>
                        <p className="tabular-nums text-[12px] text-[var(--text-secondary)]">
                          Owes{" "}
                          {formatMinorCurrency(
                            customer.outstandingMinor,
                            "NGN",
                            "en-NG",
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRepaySheetCustomer(customer)}
                        className="shrink-0 rounded-full bg-[var(--green-soft)] px-3.5 py-1.5 text-[12px] font-bold text-[var(--green-primary)] transition active:scale-95"
                      >
                        Repay
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {creditMode === "given" && knownCustomerNames.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {knownCustomerNames.slice(0, 5).map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setCustomerName(name)}
                      className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[11px] font-semibold text-[var(--text-secondary)] transition active:scale-95"
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex h-12 items-center rounded-full border border-[var(--border-dashed)] bg-[var(--bg-surface)] pr-1.5 pl-4 transition focus-within:border-[var(--green-primary)]">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Customer name"
                  className="min-w-0 flex-1 bg-transparent text-[14px] font-medium outline-none placeholder:text-[var(--text-muted)]"
                />
                <span className="mx-2 h-4 w-px bg-[var(--border-dashed)]" />
                <span className="mr-1 text-sm font-bold text-[var(--text-muted)]">
                  ₦
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={creditAmountText}
                  onChange={(e) => setCreditAmountText(e.target.value)}
                  placeholder="Amount"
                  className="tabular-nums w-24 bg-transparent text-[14px] font-semibold outline-none placeholder:text-[var(--text-muted)]"
                />
                <button
                  type="button"
                  onClick={handleAddCreditOrRepayment}
                  aria-label="Add credit or repayment"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--green-primary)] text-base font-bold text-white transition active:scale-90"
                >
                  +
                </button>
              </div>

              {creditMode === "given" ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setCreditType("goods_on_credit")}
                    className={`rounded-full px-3.5 py-1.5 text-[12px] font-bold transition ${
                      creditType === "goods_on_credit"
                        ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                    }`}
                  >
                    Goods on Credit
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreditType("cash_loan")}
                    className={`rounded-full px-3.5 py-1.5 text-[12px] font-bold transition ${
                      creditType === "cash_loan"
                        ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                    }`}
                  >
                    Cash Loan
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setRepaymentChannel("cash")}
                    className={`rounded-full px-3.5 py-1.5 text-[12px] font-bold transition ${
                      repaymentChannel === "cash"
                        ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                    }`}
                  >
                    Paid Cash
                  </button>
                  <button
                    type="button"
                    onClick={() => setRepaymentChannel("pos")}
                    className={`rounded-full px-3.5 py-1.5 text-[12px] font-bold transition ${
                      repaymentChannel === "pos"
                        ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                    }`}
                  >
                    Paid POS
                  </button>
                </div>
              )}

              {(creditsGiven.length > 0 || creditRepayments.length > 0) && (
                <div className="divide-y divide-[var(--border-dashed)] pt-1">
                  {creditsGiven.map((item, idx) => (
                    <div
                      key={item.id ?? `cg-${idx}`}
                      className="flex items-center justify-between py-2.5 text-[13px]"
                    >
                      <span className="font-medium text-[var(--text-primary)]">
                        {item.customerName}{" "}
                        <span className="text-amber-600 dark:text-amber-400">
                          ·{" "}
                          {item.creditType === "goods_on_credit"
                            ? "Goods"
                            : "Cash loan"}
                        </span>
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="tabular-nums font-bold">
                          {formatMinorCurrency(
                            item.amountMinor,
                            "NGN",
                            "en-NG",
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setCreditsGiven((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          aria-label="Remove credit entry"
                          className="text-xs font-bold text-[var(--text-muted)] hover:text-red-500"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}

                  {creditRepayments.map((item, idx) => (
                    <div
                      key={item.id ?? `cr-${idx}`}
                      className="flex items-center justify-between py-2.5 text-[13px]"
                    >
                      <span className="font-medium text-[var(--text-primary)]">
                        {item.customerName}{" "}
                        <span className="text-[var(--green-primary)]">
                          · Repaid ({item.paymentChannel ?? "cash"})
                        </span>
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="tabular-nums font-bold text-[var(--green-primary)]">
                          +
                          {formatMinorCurrency(
                            item.amountMinor,
                            "NGN",
                            "en-NG",
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCreditMode("repaid");
                            setCustomerName(item.customerName);
                            setCreditAmountText(
                              minorToInputText(item.amountMinor),
                            );
                            setRepaymentChannel(item.paymentChannel ?? "cash");
                            setCreditRepayments((prev) =>
                              prev.filter((_, i) => i !== idx),
                            );
                          }}
                          className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-secondary)]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCreditRepayments((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          aria-label="Remove repayment"
                          className="text-xs font-bold text-[var(--text-muted)] hover:text-red-500"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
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

          {/* Sticky Bottom Deterministic Summary + CTA */}
          <footer className="sticky bottom-0 border-t border-[var(--border-dashed)] bg-[var(--bg-canvas)]/95 px-6 pt-3 pb-[max(1.1rem,env(safe-area-inset-bottom))] backdrop-blur-md">
            <div className="mb-3 space-y-1 text-[12px]">
              {liveMetrics.openingLiquidMinor > 0 && (
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>
                    Closing{" "}
                    <strong className="tabular-nums text-[var(--text-secondary)]">
                      {formatMinorCurrency(
                        liveMetrics.closingLiquidMinor,
                        "NGN",
                        "en-NG",
                      )}
                    </strong>{" "}
                    − Open{" "}
                    <strong className="tabular-nums text-[var(--text-secondary)]">
                      {formatMinorCurrency(
                        liveMetrics.openingLiquidMinor,
                        "NGN",
                        "en-NG",
                      )}
                    </strong>
                  </span>
                  <span>Today&apos;s gain</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">
                  Today&apos;s Sales{" "}
                  <strong className="tabular-nums text-[var(--text-primary)]">
                    {formatMinorCurrency(
                      liveMetrics.totalRevenueMinor,
                      "NGN",
                      "en-NG",
                    )}
                  </strong>
                </span>
                <span
                  className={`tabular-nums font-bold ${
                    liveMetrics.netProfitMinor >= 0
                      ? "text-[var(--green-primary)]"
                      : "text-red-600 dark:text-red-400"
                  }`}
                >
                  Profit {liveMetrics.netProfitMinor >= 0 ? "+" : ""}
                  {formatMinorCurrency(
                    liveMetrics.netProfitMinor,
                    "NGN",
                    "en-NG",
                  )}{" "}
                  ({liveMetrics.netMarginPct}%)
                </span>
              </div>
            </div>

            {liveMetrics.hasNegativeSalesInflow && (
              <p className="mb-2.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                Your closing Cash + POS is less than what you opened with minus
                spending — double-check your count.
              </p>
            )}

            <button
              type="submit"
              className="h-14 w-full rounded-full bg-[var(--cta-bg)] text-[15px] font-bold text-[var(--cta-fg)] shadow-sm transition active:scale-[0.98]"
            >
              {editingExisting ? "Update Closeout" : "Save Closeout"}
            </button>
          </footer>
        </form>

        {repaySheetCustomer && (
          <RepaymentBottomSheet
            customerName={repaySheetCustomer.customerName}
            outstandingMinor={repaySheetCustomer.outstandingMinor}
            defaultChannel={repaymentChannel}
            onClose={() => setRepaySheetCustomer(null)}
            onConfirm={(payment) => {
              setErrorMsg(null);
              setCreditRepayments((prev) => [
                ...prev,
                {
                  id: crypto.randomUUID(),
                  customerName: payment.customerName,
                  amountMinor: payment.amountMinor,
                  paymentChannel: payment.paymentChannel,
                },
              ]);
              setRepaySheetCustomer(null);
            }}
          />
        )}
      </div>
    </div>
  );
}
