import { describe, expect, it } from "vitest";
import {
  calculateCustomerCreditLedger,
  calculateLedgerTimeline,
  calculatePeriodSummary,
  type DailyCloseoutInput,
} from "@/lib/accounting";
import {
  addCreditGivenForDate,
  addCreditRepaymentForDate,
  createEmptyCloseouts,
  deleteCloseoutByDate,
  deleteCreditGivenInDate,
  deleteCreditRepaymentInDate,
  getPreviousCloseBalance,
  saveOpeningBalanceForDate,
  updateCreditGivenInDate,
  updateCreditRepaymentInDate,
  upsertCloseoutInList,
} from "@/lib/ledger/local-state";

const SAMPLE_ENTRIES: DailyCloseoutInput[] = [
  {
    closeoutDate: "2026-12-01",
    closingCashMinor: 3000000,
    closingPosMinor: 1500000,
    isBaseline: true,
    outflows: [],
    creditsGiven: [],
    creditRepayments: [],
  },
  {
    closeoutDate: "2026-12-02",
    closingCashMinor: 3520000,
    closingPosMinor: 1640000,
    outflows: [{ amountMinor: 400000, tag: "restock" }],
    creditsGiven: [],
    creditRepayments: [],
  },
  {
    closeoutDate: "2026-12-03",
    closingCashMinor: 3900000,
    closingPosMinor: 1720000,
    outflows: [{ amountMinor: 500000, tag: "restock" }],
    creditsGiven: [
      {
        customerName: "Musa Ibrahim",
        creditType: "goods_on_credit",
        amountMinor: 250000,
      },
    ],
    creditRepayments: [],
  },
];

describe("Local ledger state & closeout upsert/edit lifecycle", () => {
  it("starts with an empty ledger at zero balance", () => {
    const defaults = createEmptyCloseouts();
    expect(defaults).toEqual([]);

    const timeline = calculateLedgerTimeline(defaults);
    const summary = calculatePeriodSummary(timeline);
    expect(summary.endingLiquidMinor).toBe(0);
    expect(summary.operatingProfitMinor).toBe(0);
    expect(summary.operatingNetMarginPct).toBe(0);
  });

  it("inserts a new closeout date and updates an existing date without duplicates", () => {
    const targetDate = "2026-12-03";

    const updated = upsertCloseoutInList(SAMPLE_ENTRIES, {
      closeoutDate: targetDate,
      closingCashMinor: 4100000,
      closingPosMinor: 1900000,
      outflows: [{ amountMinor: 250000, tag: "restock" }],
      creditsGiven: [],
      creditRepayments: [],
    });

    expect(updated).toHaveLength(3);
    expect(
      updated.find((d) => d.closeoutDate === targetDate)?.closingCashMinor,
    ).toBe(4100000);

    const added = upsertCloseoutInList(updated, {
      closeoutDate: "2026-12-31",
      closingCashMinor: 4500000,
      closingPosMinor: 2000000,
      outflows: [],
      creditsGiven: [],
      creditRepayments: [],
    });

    expect(added).toHaveLength(4);
    expect(added.at(-1)?.closeoutDate).toBe("2026-12-31");
  });

  it("rejects invalid closeout payloads on upsert", () => {
    const initial: DailyCloseoutInput[] = [];
    expect(() =>
      upsertCloseoutInList(initial, {
        closeoutDate: "invalid-date",
        closingCashMinor: 100,
        closingPosMinor: 100,
        outflows: [],
        creditsGiven: [],
        creditRepayments: [],
      }),
    ).toThrow();
  });

  it("deletes a closeout date cleanly and preserves chronological order", () => {
    const middleDate = "2026-12-02";
    const afterDelete = deleteCloseoutByDate(SAMPLE_ENTRIES, middleDate);

    expect(afterDelete).toHaveLength(2);
    expect(afterDelete.some((d) => d.closeoutDate === middleDate)).toBe(false);
  });

  it("retrieves previous day close balance and saves opening balance cleanly", () => {
    const targetDate = "2026-12-04";

    const prev = getPreviousCloseBalance(SAMPLE_ENTRIES, targetDate);
    expect(prev).toEqual({
      closeoutDate: "2026-12-03",
      closingCashMinor: 3900000,
      closingPosMinor: 1720000,
    });

    const opened = saveOpeningBalanceForDate(SAMPLE_ENTRIES, {
      closeoutDate: targetDate,
      openingCashMinor: prev!.closingCashMinor,
      openingPosMinor: prev!.closingPosMinor,
    });

    const newEntry = opened.find((d) => d.closeoutDate === targetDate);
    expect(newEntry?.isDayClosed).toBe(false);
    expect(newEntry?.openingCashMinor).toBe(3900000);
    expect(newEntry?.openingPosMinor).toBe(1720000);
  });

  it("logs, edits, and deletes mid-day credits and repayments without zeroing liquid balance", () => {
    const date = "2026-12-04";

    // Log credit mid-day before closing
    let list = addCreditGivenForDate(SAMPLE_ENTRIES, date, {
      customerName: "Bola",
      creditType: "goods_on_credit",
      amountMinor: 500000,
    });

    const createdDay = list.find((d) => d.closeoutDate === date);
    expect(createdDay?.isDayClosed).toBe(false);
    expect(createdDay?.closingCashMinor).toBe(3900000); // Preserves prior close
    expect(createdDay?.creditsGiven).toHaveLength(1);

    // Edit that credit amount and type
    list = updateCreditGivenInDate(list, date, 0, {
      customerName: "Bola",
      creditType: "cash_loan",
      amountMinor: 700000,
    });

    // Log partial repayment
    list = addCreditRepaymentForDate(list, date, {
      customerName: "Bola",
      amountMinor: 200000,
      paymentChannel: "pos",
    });

    let ledger = calculateCustomerCreditLedger(list);
    let bola = ledger.find((c) => c.customerKey === "bola");
    expect(bola?.cashLoanMinor).toBe(700000);
    expect(bola?.totalRepaidMinor).toBe(200000);
    expect(bola?.outstandingMinor).toBe(500000);

    // Edit repayment amount
    list = updateCreditRepaymentInDate(list, date, 0, {
      customerName: "Bola",
      amountMinor: 700000,
      paymentChannel: "cash",
    });

    ledger = calculateCustomerCreditLedger(list);
    bola = ledger.find((c) => c.customerKey === "bola");
    expect(bola?.outstandingMinor).toBe(0);

    // Delete repayment and credit
    list = deleteCreditRepaymentInDate(list, date, 0);
    list = deleteCreditGivenInDate(list, date, 0);
    ledger = calculateCustomerCreditLedger(list);
    expect(ledger.find((c) => c.customerKey === "bola")).toBeUndefined();
  });
});
