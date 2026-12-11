export const KUDILOG_APP_VERSION = "0.0.1";

export type NotificationPermissionState =
  | "granted"
  | "denied"
  | "default"
  | "unsupported";

export type ShopReminderKind = "open" | "close" | "test";

export function parseShopTimeToMinutes(timeLabel: string): number | null {
  const trimmed = timeLabel.trim();
  if (!trimmed) return null;

  // Match 12-hour format like "8:00 AM" or "10:30 PM"
  const twelveHour = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(trimmed);
  if (twelveHour) {
    const rawHour = Number(twelveHour[1]);
    const minute = Number(twelveHour[2]);
    const period = (twelveHour[3] ?? "").toUpperCase();
    if (
      !Number.isInteger(rawHour) ||
      !Number.isInteger(minute) ||
      rawHour < 1 ||
      rawHour > 12 ||
      minute < 0 ||
      minute > 59
    ) {
      return null;
    }
    let hour24 = rawHour % 12;
    if (period === "PM") {
      hour24 += 12;
    }
    return hour24 * 60 + minute;
  }

  // Match 24-hour format like "08:00" or "20:30"
  const twentyFour = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (twentyFour) {
    const hour = Number(twentyFour[1]);
    const minute = Number(twentyFour[2]);
    if (
      !Number.isInteger(hour) ||
      !Number.isInteger(minute) ||
      hour < 0 ||
      hour > 23 ||
      minute < 0 ||
      minute > 59
    ) {
      return null;
    }
    return hour * 60 + minute;
  }

  return null;
}

export function formatMinutesTo12h(totalMinutes: number): string {
  const clamped = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const hour24 = Math.floor(clamped / 60);
  const minute = clamped % 60;
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
}

export function formatTimeLabelTo24hInput(timeLabel: string): string {
  const mins = parseShopTimeToMinutes(timeLabel);
  if (mins === null) return "08:00";
  const hour = Math.floor(mins / 60);
  const minute = mins % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function format24hInputToTimeLabel(value24h: string): string {
  const mins = parseShopTimeToMinutes(value24h);
  if (mins === null) return value24h.trim() || "8:00 AM";
  return formatMinutesTo12h(mins);
}

export interface EvaluateReminderInput {
  now: Date;
  todayDate: string;
  openingTime: string;
  closingTime: string;
  openingReminderEnabled: boolean;
  closingReminderEnabled: boolean;
  isTodayOpened: boolean;
  isTodayClosed: boolean;
  lastOpenReminderDate: string | null;
  lastCloseReminderDate: string | null;
}

export function evaluateDueReminder(
  input: EvaluateReminderInput,
): "open" | "close" | null {
  const nowMinutes = input.now.getHours() * 60 + input.now.getMinutes();
  const openMinutes = parseShopTimeToMinutes(input.openingTime);
  const closeMinutes = parseShopTimeToMinutes(input.closingTime);

  if (
    input.closingReminderEnabled &&
    closeMinutes !== null &&
    !input.isTodayClosed &&
    input.lastCloseReminderDate !== input.todayDate &&
    nowMinutes >= closeMinutes
  ) {
    return "close";
  }

  if (
    input.openingReminderEnabled &&
    openMinutes !== null &&
    !input.isTodayOpened &&
    input.lastOpenReminderDate !== input.todayDate &&
    nowMinutes >= openMinutes &&
    (closeMinutes === null || closeMinutes <= openMinutes || nowMinutes < closeMinutes)
  ) {
    return "open";
  }

  return null;
}

export function getNotificationPermissionState(): NotificationPermissionState {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return "unsupported";
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return "unsupported";
  }
  if (Notification.permission === "granted") {
    return "granted";
  }
  const result = await Notification.requestPermission();
  return result;
}

export async function dispatchShopNotification(params: {
  kind: ShopReminderKind;
  businessName: string;
  timeLabel?: string;
}): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    typeof Notification === "undefined" ||
    Notification.permission !== "granted"
  ) {
    return false;
  }

  const title =
    params.kind === "open"
      ? `Open ${params.businessName}`
      : params.kind === "close"
        ? `Close out ${params.businessName}`
        : `${params.businessName} reminders active`;

  const body =
    params.kind === "open"
      ? `Opening hour (${params.timeLabel ?? "morning"}) — record today's starting Cash & POS in 10 seconds.`
      : params.kind === "close"
        ? `Closing hour (${params.timeLabel ?? "evening"}) — count Cash & POS to save today's profit.`
        : "You'll get notified at your store's opening and closing times.";

  const targetUrl =
    params.kind === "open"
      ? "/open"
      : params.kind === "close"
        ? "/closeout"
        : "/";

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: "/icons/icon-192.png",
          badge: "/icons/icon-192.png",
          tag: `kudilog-${params.kind}`,
          data: { url: targetUrl },
        });
        return true;
      }
    }

    new Notification(title, {
      body,
      icon: "/icons/icon-192.png",
      tag: `kudilog-${params.kind}`,
    });
    return true;
  } catch {
    return false;
  }
}
