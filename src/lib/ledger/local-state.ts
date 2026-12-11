import { z } from "zod";
import {
  calculateLedgerTimeline,
  DailyCloseoutInputSchema,
  type CreditGivenItem,
  type CreditRepaymentItem,
  type DailyCloseoutInput,
} from "@/lib/accounting";
import { diffCloseoutsByDate, getOfflineSyncEngine } from "@/lib/offline";
import type { StoreType } from "@/lib/supabase/types";

export interface ShopProfile {
  businessName: string;
  businessType: StoreType;
  openingTime?: string;
  closingTime: string;
  openingReminderEnabled?: boolean;
  closingReminderEnabled?: boolean;
  onboardingCompleted: boolean;
}

export const ShopProfileUpdateSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(1, "Store name is required")
    .max(80, "Store name must be 80 characters or fewer"),
  businessType: z.enum([
    "provisions_retail",
    "pos_agent",
    "food_drinks",
    "beauty_pharmacy",
    "other",
  ]),
  openingTime: z.string().trim().min(1, "Opening time is required").max(20),
  closingTime: z.string().trim().min(1, "Closing time is required").max(20),
  openingReminderEnabled: z.boolean(),
  closingReminderEnabled: z.boolean(),
});

export type ShopProfileUpdate = z.infer<typeof ShopProfileUpdateSchema>;

export interface LocalLedgerState {
  profile: ShopProfile | null;
  closeouts: DailyCloseoutInput[];
  theme?: "light" | "dark";
}

const LOCAL_STORAGE_KEY = "kudilog_live_state_v1";
const LOCAL_STATE_EVENT = "kudilog-local-state-change";

export function getTodayCalendarDate(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function shiftCalendarDate(
  calendarDate: string,
  daysOffset: number,
): string {
  const [y, m, d] = calendarDate.split("-").map(Number);
  if (!y || !m || !d) return getTodayCalendarDate();
  const dt = new Date(Date.UTC(y, m - 1, d + daysOffset));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function createEmptyCloseouts(): DailyCloseoutInput[] {
  return [];
}

const DEFAULT_LOCAL_STATE: LocalLedgerState = {
  profile: null,
  closeouts: createEmptyCloseouts(),
  theme: "light",
};

let cachedRaw: string | null | undefined;
let cachedSnapshot: LocalLedgerState = DEFAULT_LOCAL_STATE;

export function upsertCloseoutInList(
  existing: DailyCloseoutInput[],
  rawIncoming: DailyCloseoutInput,
): DailyCloseoutInput[] {
  const parsed = DailyCloseoutInputSchema.parse(rawIncoming);
  const filtered = existing.filter(
    (entry) => entry.closeoutDate !== parsed.closeoutDate,
  );
  return [...filtered, parsed].sort((a, b) =>
    a.closeoutDate.localeCompare(b.closeoutDate),
  );
}

export function getPreviousCloseBalance(
  existing: DailyCloseoutInput[],
  targetDate: string,
): {
  closeoutDate: string;
  closingCashMinor: number;
  closingPosMinor: number;
} | null {
  const prior = existing
    .filter((entry) => entry.closeoutDate < targetDate)
    .sort((a, b) => a.closeoutDate.localeCompare(b.closeoutDate));
  const last = prior.at(-1);
  if (!last) return null;
  return {
    closeoutDate: last.closeoutDate,
    closingCashMinor: last.closingCashMinor,
    closingPosMinor: last.closingPosMinor,
  };
}

export function saveOpeningBalanceForDate(
  existing: DailyCloseoutInput[],
  params: {
    closeoutDate: string;
    openingCashMinor: number;
    openingPosMinor: number;
  },
): DailyCloseoutInput[] {
  const current = existing.find(
    (entry) => entry.closeoutDate === params.closeoutDate,
  );
  const nextEntry: DailyCloseoutInput = current
    ? {
        ...current,
        openingCashMinor: params.openingCashMinor,
        openingPosMinor: params.openingPosMinor,
      }
    : {
        closeoutDate: params.closeoutDate,
        openingCashMinor: params.openingCashMinor,
        openingPosMinor: params.openingPosMinor,
        closingCashMinor: params.openingCashMinor,
        closingPosMinor: params.openingPosMinor,
        isBaseline: false,
        isDayClosed: false,
        outflows: [],
        creditsGiven: [],
        creditRepayments: [],
      };

  return upsertCloseoutInList(existing, nextEntry);
}

export function deleteCloseoutByDate(
  existing: DailyCloseoutInput[],
  closeoutDate: string,
): DailyCloseoutInput[] {
  return existing
    .filter((entry) => entry.closeoutDate !== closeoutDate)
    .sort((a, b) => a.closeoutDate.localeCompare(b.closeoutDate));
}

function ensureDayEntryForCreditAction(
  existing: DailyCloseoutInput[],
  targetDate: string,
): DailyCloseoutInput {
  const current = existing.find((entry) => entry.closeoutDate === targetDate);
  if (current) return current;

  const prev = getPreviousCloseBalance(existing, targetDate);
  const openingCash = prev?.closingCashMinor ?? 0;
  const openingPos = prev?.closingPosMinor ?? 0;

  return {
    closeoutDate: targetDate,
    openingCashMinor: openingCash,
    openingPosMinor: openingPos,
    closingCashMinor: openingCash,
    closingPosMinor: openingPos,
    isBaseline: false,
    isDayClosed: false,
    outflows: [],
    creditsGiven: [],
    creditRepayments: [],
  };
}

function makeItemId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function addCreditGivenForDate(
  existing: DailyCloseoutInput[],
  targetDate: string,
  item: Omit<CreditGivenItem, "id"> & { id?: string },
): DailyCloseoutInput[] {
  const entry = ensureDayEntryForCreditAction(existing, targetDate);
  const nextEntry: DailyCloseoutInput = {
    ...entry,
    creditsGiven: [
      ...entry.creditsGiven,
      { ...item, id: item.id ?? makeItemId() },
    ],
  };
  return upsertCloseoutInList(existing, nextEntry);
}

export function addCreditRepaymentForDate(
  existing: DailyCloseoutInput[],
  targetDate: string,
  item: Omit<CreditRepaymentItem, "id"> & { id?: string },
): DailyCloseoutInput[] {
  const entry = ensureDayEntryForCreditAction(existing, targetDate);
  const nextEntry: DailyCloseoutInput = {
    ...entry,
    creditRepayments: [
      ...entry.creditRepayments,
      { ...item, id: item.id ?? makeItemId() },
    ],
  };
  return upsertCloseoutInList(existing, nextEntry);
}

export function updateCreditGivenInDate(
  existing: DailyCloseoutInput[],
  targetDate: string,
  index: number,
  updated: CreditGivenItem,
): DailyCloseoutInput[] {
  const entry = existing.find((d) => d.closeoutDate === targetDate);
  if (!entry || index < 0 || index >= entry.creditsGiven.length) {
    return existing;
  }
  const nextCredits = entry.creditsGiven.map((item, idx) =>
    idx === index ? { ...updated, id: item.id ?? updated.id ?? makeItemId() } : item,
  );
  return upsertCloseoutInList(existing, {
    ...entry,
    creditsGiven: nextCredits,
  });
}

export function deleteCreditGivenInDate(
  existing: DailyCloseoutInput[],
  targetDate: string,
  index: number,
): DailyCloseoutInput[] {
  const entry = existing.find((d) => d.closeoutDate === targetDate);
  if (!entry || index < 0 || index >= entry.creditsGiven.length) {
    return existing;
  }
  return upsertCloseoutInList(existing, {
    ...entry,
    creditsGiven: entry.creditsGiven.filter((_, idx) => idx !== index),
  });
}

export function updateCreditRepaymentInDate(
  existing: DailyCloseoutInput[],
  targetDate: string,
  index: number,
  updated: CreditRepaymentItem,
): DailyCloseoutInput[] {
  const entry = existing.find((d) => d.closeoutDate === targetDate);
  if (!entry || index < 0 || index >= entry.creditRepayments.length) {
    return existing;
  }
  const nextRepayments = entry.creditRepayments.map((item, idx) =>
    idx === index ? { ...updated, id: item.id ?? updated.id ?? makeItemId() } : item,
  );
  return upsertCloseoutInList(existing, {
    ...entry,
    creditRepayments: nextRepayments,
  });
}

export function deleteCreditRepaymentInDate(
  existing: DailyCloseoutInput[],
  targetDate: string,
  index: number,
): DailyCloseoutInput[] {
  const entry = existing.find((d) => d.closeoutDate === targetDate);
  if (!entry || index < 0 || index >= entry.creditRepayments.length) {
    return existing;
  }
  return upsertCloseoutInList(existing, {
    ...entry,
    creditRepayments: entry.creditRepayments.filter((_, idx) => idx !== index),
  });
}

export function loadLocalLedgerState(): LocalLedgerState {
  if (typeof window === "undefined") {
    return {
      profile: null,
      closeouts: createEmptyCloseouts(),
    };
  }

  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      return {
        profile: null,
        closeouts: createEmptyCloseouts(),
      };
    }

    const parsed = JSON.parse(raw) as Partial<LocalLedgerState>;
    const validCloseouts: DailyCloseoutInput[] = [];
    if (Array.isArray(parsed.closeouts)) {
      for (const entry of parsed.closeouts) {
        const res = DailyCloseoutInputSchema.safeParse(entry);
        if (res.success) {
          validCloseouts.push(res.data);
        }
      }
    }

    const normalizedProfile: ShopProfile | null = parsed.profile
      ? {
          businessName: parsed.profile.businessName || "Your shop",
          businessType: parsed.profile.businessType ?? "provisions_retail",
          openingTime: parsed.profile.openingTime ?? "8:00 AM",
          closingTime: parsed.profile.closingTime || "8:00 PM",
          openingReminderEnabled:
            parsed.profile.openingReminderEnabled ?? false,
          closingReminderEnabled:
            parsed.profile.closingReminderEnabled ?? false,
          onboardingCompleted: Boolean(parsed.profile.onboardingCompleted),
        }
      : null;

    return {
      profile: normalizedProfile,
      closeouts: validCloseouts.sort((a, b) =>
        a.closeoutDate.localeCompare(b.closeoutDate),
      ),
      theme: parsed.theme === "dark" ? "dark" : "light",
    };
  } catch {
    return {
      profile: null,
      closeouts: createEmptyCloseouts(),
      theme: "light",
    };
  }
}

function writeLocalLedgerState(state: LocalLedgerState): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(state);
    window.localStorage.setItem(LOCAL_STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedSnapshot = state;
    window.dispatchEvent(new Event(LOCAL_STATE_EVENT));
  } catch {
    // Local storage is an optimization; the IndexedDB sync queue remains the durable offline store.
  }
}

export function applyHydratedCloseouts(closeouts: DailyCloseoutInput[]): void {
  if (typeof window === "undefined") return;
  const current = getLocalLedgerSnapshot();
  const diff = diffCloseoutsByDate(current.closeouts, closeouts);
  if (diff.upserts.length === 0 && diff.deletes.length === 0) {
    return;
  }
  writeLocalLedgerState({
    ...current,
    closeouts: [...closeouts].sort((a, b) =>
      a.closeoutDate.localeCompare(b.closeoutDate),
    ),
  });
}

export function applyHydratedProfile(remote: {
  business_name: string;
  business_type: StoreType;
  opening_time?: string;
  closing_time?: string;
  onboarding_completed: boolean;
}): void {
  if (typeof window === "undefined") return;
  const current = getLocalLedgerSnapshot();
  const nextProfile: ShopProfile = {
    businessName: remote.business_name,
    businessType: remote.business_type,
    openingTime: remote.opening_time ?? current.profile?.openingTime ?? "8:00 AM",
    closingTime: remote.closing_time ?? current.profile?.closingTime ?? "8:00 PM",
    openingReminderEnabled: current.profile?.openingReminderEnabled ?? false,
    closingReminderEnabled: current.profile?.closingReminderEnabled ?? false,
    onboardingCompleted: remote.onboarding_completed,
  };

  if (JSON.stringify(current.profile) === JSON.stringify(nextProfile)) {
    return;
  }

  writeLocalLedgerState({
    ...current,
    profile: nextProfile,
  });
}

export function saveLocalLedgerState(state: LocalLedgerState): void {
  if (typeof window === "undefined") return;

  const previous = getLocalLedgerSnapshot();
  const diff = diffCloseoutsByDate(previous.closeouts, state.closeouts);
  writeLocalLedgerState(state);

  if (diff.upserts.length > 0 || diff.deletes.length > 0) {
    const engine = getOfflineSyncEngine();
    void engine
      .enqueueDiffs(previous.closeouts, state.closeouts)
      .then(async () => {
        if (typeof navigator !== "undefined" && navigator.onLine !== false) {
          await engine.flushQueue();
        }
      })
      .catch(() => {
        // Offline queue writes safely degrade when IndexedDB is unavailable
      });
  }
}

export async function clearLocalLedgerState(): Promise<LocalLedgerState> {
  const fresh: LocalLedgerState = {
    profile: null,
    closeouts: createEmptyCloseouts(),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(LOCAL_STORAGE_KEY);
      cachedRaw = null;
      cachedSnapshot = fresh;
      window.dispatchEvent(new Event(LOCAL_STATE_EVENT));
    } catch {
      // Ignore storage errors
    }
    await getOfflineSyncEngine().clearAll();
  }
  return fresh;
}

export function getLocalLedgerSnapshot(): LocalLedgerState {
  if (typeof window === "undefined") {
    return DEFAULT_LOCAL_STATE;
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw === cachedRaw) {
      return cachedSnapshot;
    }
    cachedRaw = raw;
    cachedSnapshot = raw ? loadLocalLedgerState() : DEFAULT_LOCAL_STATE;
    return cachedSnapshot;
  } catch {
    return DEFAULT_LOCAL_STATE;
  }
}

export function getLocalLedgerServerSnapshot(): LocalLedgerState {
  return DEFAULT_LOCAL_STATE;
}

export function subscribeLocalLedgerState(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const handler = () => {
    cachedRaw = undefined;
    onStoreChange();
  };
  window.addEventListener("storage", handler);
  window.addEventListener(LOCAL_STATE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(LOCAL_STATE_EVENT, handler);
  };
}

export function buildUpdatedShopProfile(
  existing: ShopProfile | null,
  rawUpdate: ShopProfileUpdate,
): ShopProfile {
  const parsed = ShopProfileUpdateSchema.parse(rawUpdate);
  return {
    businessName: parsed.businessName,
    businessType: parsed.businessType,
    openingTime: parsed.openingTime,
    closingTime: parsed.closingTime,
    openingReminderEnabled: parsed.openingReminderEnabled,
    closingReminderEnabled: parsed.closingReminderEnabled,
    onboardingCompleted: existing?.onboardingCompleted ?? true,
  };
}

function escapeCsvCell(value: string | number | boolean): string {
  const text = String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function exportCloseoutsCsv(closeouts: DailyCloseoutInput[]): string {
  const timeline = calculateLedgerTimeline(closeouts);
  const header = [
    "date",
    "status",
    "opening_cash_ngn",
    "opening_pos_ngn",
    "closing_cash_ngn",
    "closing_pos_ngn",
    "sales_ngn",
    "restock_spent_ngn",
    "other_spent_ngn",
    "credit_given_ngn",
    "credit_repaid_ngn",
    "net_profit_ngn",
  ].join(",");

  const toNairaStr = (minor: number) => (minor / 100).toFixed(2);

  const rows = timeline.map((day) =>
    [
      day.closeoutDate,
      day.isBaseline ? "baseline" : day.isDayClosed ? "closed" : "open",
      toNairaStr(day.openingCashMinor),
      toNairaStr(day.openingPosMinor),
      toNairaStr(day.closingCashMinor),
      toNairaStr(day.closingPosMinor),
      toNairaStr(day.totalRevenueMinor),
      toNairaStr(day.outflows.restockMinor),
      toNairaStr(day.outflows.otherMinor),
      toNairaStr(day.credits.totalCreditGivenMinor),
      toNairaStr(day.credits.totalRepaymentsMinor),
      toNairaStr(day.netProfitMinor),
    ]
      .map(escapeCsvCell)
      .join(","),
  );

  return [header, ...rows].join("\n");
}

export function exportLedgerBackupJson(state: LocalLedgerState): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      currency: "NGN",
      profile: state.profile,
      closeouts: state.closeouts,
    },
    null,
    2,
  );
}
