import { describe, expect, it } from "vitest";
import {
  buildUpdatedShopProfile,
  exportCloseoutsCsv,
} from "@/lib/ledger/local-state";
import {
  evaluateDueReminder,
  format24hInputToTimeLabel,
  formatTimeLabelTo24hInput,
  parseShopTimeToMinutes,
} from "@/lib/pwa/reminders";

describe("Stage 6 Shop Hours, Notification Reminders & Settings Helpers", () => {
  it("converts cleanly between 12h labels and 24h HTML time input values", () => {
    expect(parseShopTimeToMinutes("8:00 AM")).toBe(480);
    expect(parseShopTimeToMinutes("8:30 PM")).toBe(1230);
    expect(formatTimeLabelTo24hInput("8:00 AM")).toBe("08:00");
    expect(formatTimeLabelTo24hInput("8:30 PM")).toBe("20:30");
    expect(format24hInputToTimeLabel("07:15")).toBe("7:15 AM");
    expect(format24hInputToTimeLabel("21:45")).toBe("9:45 PM");
  });

  it("evaluates due opening and closing reminders accurately without double-firing", () => {
    const todayDate = "2026-12-07";

    // Morning past opening time, not yet opened
    expect(
      evaluateDueReminder({
        now: new Date(2026, 11, 7, 8, 15, 0),
        todayDate,
        openingTime: "8:00 AM",
        closingTime: "8:00 PM",
        openingReminderEnabled: true,
        closingReminderEnabled: true,
        isTodayOpened: false,
        isTodayClosed: false,
        lastOpenReminderDate: null,
        lastCloseReminderDate: null,
      }),
    ).toBe("open");

    // Same day after open reminder already fired -> null
    expect(
      evaluateDueReminder({
        now: new Date(2026, 11, 7, 9, 0, 0),
        todayDate,
        openingTime: "8:00 AM",
        closingTime: "8:00 PM",
        openingReminderEnabled: true,
        closingReminderEnabled: true,
        isTodayOpened: false,
        isTodayClosed: false,
        lastOpenReminderDate: todayDate,
        lastCloseReminderDate: null,
      }),
    ).toBeNull();

    // Evening past closing time, not yet closed -> close
    expect(
      evaluateDueReminder({
        now: new Date(2026, 11, 7, 20, 5, 0),
        todayDate,
        openingTime: "8:00 AM",
        closingTime: "8:00 PM",
        openingReminderEnabled: true,
        closingReminderEnabled: true,
        isTodayOpened: true,
        isTodayClosed: false,
        lastOpenReminderDate: todayDate,
        lastCloseReminderDate: null,
      }),
    ).toBe("close");

    // Once closed out for the day -> null
    expect(
      evaluateDueReminder({
        now: new Date(2026, 11, 7, 21, 0, 0),
        todayDate,
        openingTime: "8:00 AM",
        closingTime: "8:00 PM",
        openingReminderEnabled: true,
        closingReminderEnabled: true,
        isTodayOpened: true,
        isTodayClosed: true,
        lastOpenReminderDate: todayDate,
        lastCloseReminderDate: null,
      }),
    ).toBeNull();
  });

  it("validates shop profile updates and exports closeouts CSV cleanly", () => {
    const updated = buildUpdatedShopProfile(null, {
      businessName: "Mama Tola Stores",
      businessType: "food_drinks",
      openingTime: "7:30 AM",
      closingTime: "9:30 PM",
      openingReminderEnabled: true,
      closingReminderEnabled: false,
    });

    expect(updated.businessName).toBe("Mama Tola Stores");
    expect(updated.openingTime).toBe("7:30 AM");
    expect(updated.closingTime).toBe("9:30 PM");
    expect(updated.closingReminderEnabled).toBe(false);

    expect(() =>
      buildUpdatedShopProfile(updated, {
        businessName: "   ",
        businessType: "food_drinks",
        openingTime: "7:30 AM",
        closingTime: "9:30 PM",
        openingReminderEnabled: true,
        closingReminderEnabled: true,
      }),
    ).toThrow();

    const csv = exportCloseoutsCsv([
      {
        closeoutDate: "2026-12-07",
        openingCashMinor: 1000000,
        openingPosMinor: 500000,
        closingCashMinor: 1800000,
        closingPosMinor: 700000,
        isBaseline: false,
        isDayClosed: true,
        outflows: [{ amountMinor: 200000, tag: "restock" }],
        creditsGiven: [],
        creditRepayments: [],
      },
    ]);

    const lines = csv.split("\n");
    expect(lines[0]).toContain("date,status,opening_cash_ngn");
    expect(lines[1]).toContain("2026-12-07,closed,10000.00,5000.00");
  });
});
