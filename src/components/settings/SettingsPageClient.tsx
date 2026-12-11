"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useOfflineSync } from "@/components/pwa/OfflineSyncProvider";
import { KudilogMark } from "@/components/stage1/KudilogMark";
import {
  buildUpdatedShopProfile,
  clearLocalLedgerState,
  exportCloseoutsCsv,
  exportLedgerBackupJson,
  getLocalLedgerServerSnapshot,
  getLocalLedgerSnapshot,
  getTodayCalendarDate,
  saveLocalLedgerState,
  subscribeLocalLedgerState,
  type ShopProfile,
} from "@/lib/ledger/local-state";
import {
  dispatchShopNotification,
  format24hInputToTimeLabel,
  formatTimeLabelTo24hInput,
  getNotificationPermissionState,
  KUDILOG_APP_VERSION,
  requestBrowserNotificationPermission,
  type NotificationPermissionState,
} from "@/lib/pwa/reminders";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { StoreType } from "@/lib/supabase/types";

const STORE_TYPES: Array<{ id: StoreType; label: string }> = [
  { id: "provisions_retail", label: "Provisions / Retail" },
  { id: "pos_agent", label: "POS Agent" },
  { id: "food_drinks", label: "Food & Drinks" },
  { id: "beauty_pharmacy", label: "Beauty / Pharmacy" },
  { id: "other", label: "Other Shop" },
];

function getStoreTypeLabel(id: StoreType): string {
  return STORE_TYPES.find((item) => item.id === id)?.label ?? "Retail Shop";
}

function triggerTextDownload(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

const FALLBACK_PROFILE: ShopProfile = {
  businessName: "Your shop",
  businessType: "provisions_retail",
  openingTime: "8:00 AM",
  closingTime: "8:00 PM",
  openingReminderEnabled: false,
  closingReminderEnabled: false,
  onboardingCompleted: false,
};

function ToggleSwitch({
  checked,
  label,
  onToggle,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
        checked ? "bg-[var(--green-primary)]" : "bg-[var(--bg-subtle)]"
      }`}
    >
      <span
        className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
          checked ? "translate-x-5" : ""
        }`}
      />
    </button>
  );
}

export function SettingsPageClient() {
  const router = useRouter();
  const localState = useSyncExternalStore(
    subscribeLocalLedgerState,
    getLocalLedgerSnapshot,
    getLocalLedgerServerSnapshot,
  );
  const {
    triggerManualSync,
    canInstallPwa,
    promptInstall,
    updateAvailable,
    checkingUpdate,
    applyingUpdate,
    updateMessage,
    checkForAppUpdate,
    applyAppUpdate,
  } = useOfflineSync();

  const isDark = localState.theme === "dark";
  const activeProfile = localState.profile ?? FALLBACK_PROFILE;

  const [view, setView] = useState<"menu" | "store">("menu");
  const [businessName, setBusinessName] = useState(activeProfile.businessName);
  const [businessType, setBusinessType] = useState<StoreType>(
    activeProfile.businessType,
  );
  const [openingTime, setOpeningTime] = useState(
    activeProfile.openingTime ?? "8:00 AM",
  );
  const [closingTime, setClosingTime] = useState(
    activeProfile.closingTime || "8:00 PM",
  );
  const [openingReminderEnabled, setOpeningReminderEnabled] = useState(
    Boolean(activeProfile.openingReminderEnabled),
  );
  const [closingReminderEnabled, setClosingReminderEnabled] = useState(
    Boolean(activeProfile.closingReminderEnabled),
  );

  const [permissionOverride, setPermissionOverride] =
    useState<NotificationPermissionState | null>(null);
  const browserPermissionState = useSyncExternalStore(
    () => () => {},
    getNotificationPermissionState,
    (): NotificationPermissionState => "default",
  );
  const permissionState = permissionOverride ?? browserPermissionState;

  const [savingProfile, setSavingProfile] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [cloudEmail, setCloudEmail] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    fetch("/api/profile", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { user?: { email?: string | null } } | null) => {
        if (active && json?.user?.email) {
          setCloudEmail(json.user.email);
        }
      })
      .catch(() => {
        // Ignore offline errors while probing cloud account
      });

    return () => {
      active = false;
    };
  }, []);

  function openStoreEditor() {
    setBusinessName(activeProfile.businessName);
    setBusinessType(activeProfile.businessType);
    setOpeningTime(activeProfile.openingTime ?? "8:00 AM");
    setClosingTime(activeProfile.closingTime || "8:00 PM");
    setNotice(null);
    setView("store");
  }

  async function handleSaveStore(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setNotice(null);
    setSavingProfile(true);

    try {
      const nextProfile = buildUpdatedShopProfile(localState.profile, {
        businessName,
        businessType,
        openingTime,
        closingTime,
        openingReminderEnabled,
        closingReminderEnabled,
      });

      const response = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          businessName: nextProfile.businessName,
          businessType: nextProfile.businessType,
          openingTime: nextProfile.openingTime,
          closingTime: nextProfile.closingTime,
          onboardingCompleted: true,
        }),
      });
      if (!response.ok) {
        const error = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        throw new Error(error?.error ?? "Could not save your shop details.");
      }

      saveLocalLedgerState({ ...localState, profile: nextProfile });
      setView("menu");
      setNotice("Store updated.");
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Could not save store details.",
      );
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleToggleReminder(kind: "open" | "close") {
    setNotice(null);
    const nextOpen =
      kind === "open" ? !openingReminderEnabled : openingReminderEnabled;
    const nextClose =
      kind === "close" ? !closingReminderEnabled : closingReminderEnabled;

    const turningOn =
      (kind === "open" && nextOpen) || (kind === "close" && nextClose);

    if (turningOn && permissionState !== "granted") {
      const perm = await requestBrowserNotificationPermission();
      setPermissionOverride(perm);
      if (perm === "denied") {
        setNotice("Enable notifications in your browser site settings.");
        return;
      }
      if (perm === "unsupported") {
        setNotice("Install Kudilog to your Home Screen for reminders.");
        return;
      }
    }

    setOpeningReminderEnabled(nextOpen);
    setClosingReminderEnabled(nextClose);
    saveLocalLedgerState({
      ...localState,
      profile: {
        ...activeProfile,
        openingReminderEnabled: nextOpen,
        closingReminderEnabled: nextClose,
      },
    });
  }

  async function handleTestReminder() {
    setNotice(null);
    if (permissionState !== "granted") {
      const perm = await requestBrowserNotificationPermission();
      setPermissionOverride(perm);
      if (perm !== "granted") {
        setNotice("Allow notifications in your browser to test reminders.");
        return;
      }
    }
    const sent = await dispatchShopNotification({
      kind: "test",
      businessName: activeProfile.businessName,
    });
    setNotice(sent ? "Test reminder sent." : "Notifications unavailable here.");
  }

  function handleExportCsv() {
    const today = getTodayCalendarDate();
    triggerTextDownload(
      `kudilog-ledger-${today}.csv`,
      exportCloseoutsCsv(localState.closeouts),
      "text/csv;charset=utf-8",
    );
  }

  function handleExportJson() {
    const today = getTodayCalendarDate();
    triggerTextDownload(
      `kudilog-backup-${today}.json`,
      exportLedgerBackupJson(localState),
      "application/json;charset=utf-8",
    );
  }

  async function handleLogOut() {
    setSigningOut(true);
    try {
      const syncResult = await triggerManualSync();
      if (syncResult.remainingCount > 0) {
        throw new Error(
          syncResult.error ??
            "Some ledger changes are still pending. Sync them before signing out.",
        );
      }

      const response = await fetch("/api/auth/signout", { method: "POST" });
      if (!response.ok) {
        const error = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        throw new Error(error?.error ?? "Could not sign out.");
      }

      await clearLocalLedgerState();
      router.push("/login");
      router.refresh();
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Could not sign out.",
      );
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className={isDark ? "dark" : ""}>
      <div className="min-h-[100dvh] bg-[var(--bg-outer)] transition-colors duration-200 sm:py-4">
        <div className="relative mx-auto flex min-h-[100dvh] max-w-[430px] flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] sm:min-h-[calc(100dvh-2rem)] sm:overflow-hidden sm:rounded-[36px] sm:shadow-2xl">
          {view === "menu" ? (
            <>
              {/* Minimal App Bar */}
              <header className="flex items-center justify-between px-6 pt-6 pb-3">
                <div className="flex items-center gap-3">
                  <Link
                    href="/"
                    aria-label="Back to home"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] transition active:scale-90"
                  >
                    <BackArrowIcon />
                  </Link>
                  <h1 className="text-[20px] font-bold tracking-tight">
                    Settings
                  </h1>
                </div>

                <Link
                  href={cloudEmail ? "/account" : "/login"}
                  className="rounded-full bg-[var(--bg-subtle)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--text-secondary)] transition active:scale-95"
                >
                  {cloudEmail ? "Account" : "Sign in"}
                </Link>
              </header>

              <main className="flex-1 space-y-5 overflow-y-auto px-6 pt-2 pb-10">
                {/* Store Identity Card */}
                <button
                  type="button"
                  onClick={openStoreEditor}
                  className="flex w-full items-center justify-between gap-3 rounded-[24px] border border-dashed border-[var(--border-dashed)] bg-[var(--bg-surface)] p-4 text-left transition active:scale-[0.98]"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] bg-gradient-to-br from-[#059669] to-[#10B981] text-white shadow-sm">
                      <KudilogMark size={26} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[16px] font-bold tracking-tight text-[var(--text-primary)]">
                        {activeProfile.businessName}
                      </p>
                      <p className="truncate text-[13px] font-medium text-[var(--text-secondary)]">
                        {getStoreTypeLabel(activeProfile.businessType)} ·{" "}
                        {activeProfile.openingTime ?? "8:00 AM"} –{" "}
                        {activeProfile.closingTime}
                      </p>
                    </div>
                  </div>

                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                    <ChevronRightIcon />
                  </span>
                </button>

                {notice && (
                  <p className="rounded-2xl bg-[var(--green-soft)] px-4 py-2.5 text-[13px] font-semibold text-[var(--green-primary)]">
                    {notice}
                  </p>
                )}

                {/* 2-Column Open / Close Reminder Bento Tiles */}
                <div className="grid grid-cols-2 gap-3.5">
                  <div className="flex flex-col justify-between rounded-[24px] border border-dashed border-[var(--border-dashed)] bg-[var(--bg-surface)] p-4">
                    <div className="flex items-center justify-between">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
                        <BellIcon />
                      </span>
                      <ToggleSwitch
                        checked={openingReminderEnabled}
                        label="Toggle opening reminder"
                        onToggle={() => void handleToggleReminder("open")}
                      />
                    </div>
                    <div className="mt-5">
                      <p className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
                        Open Alert
                      </p>
                      <p className="mt-0.5 text-[13px] font-medium text-[var(--text-secondary)]">
                        {activeProfile.openingTime ?? "8:00 AM"}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col justify-between rounded-[24px] border border-dashed border-[var(--border-dashed)] bg-[var(--bg-surface)] p-4">
                    <div className="flex items-center justify-between">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
                        <ClockIcon />
                      </span>
                      <ToggleSwitch
                        checked={closingReminderEnabled}
                        label="Toggle closing reminder"
                        onToggle={() => void handleToggleReminder("close")}
                      />
                    </div>
                    <div className="mt-5">
                      <p className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
                        Close Alert
                      </p>
                      <p className="mt-0.5 text-[13px] font-medium text-[var(--text-secondary)]">
                        {activeProfile.closingTime}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Grouped Modern Settings Surface */}
                <div className="divide-y divide-[var(--border-dashed)] rounded-[24px] border border-dashed border-[var(--border-dashed)] bg-[var(--bg-surface)]">
                  <div className="flex items-center justify-between px-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500 text-white shadow-xs">
                        <MoonIcon />
                      </span>
                      <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                        Dark Mode
                      </span>
                    </div>
                    <ToggleSwitch
                      checked={isDark}
                      label="Toggle dark mode"
                      onToggle={() =>
                      saveLocalLedgerState({
                        ...localState,
                          theme: isDark ? "light" : "dark",
                        })
                      }
                    />
                  </div>

                  <div className="px-4 py-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white shadow-xs">
                          <UpdateIcon />
                        </span>
                        <div>
                          <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                            App Update
                          </p>
                          <p className="tabular-nums text-[12px] font-medium text-[var(--text-secondary)]">
                            v{KUDILOG_APP_VERSION}
                          </p>
                        </div>
                      </div>

                      {updateAvailable ? (
                        <button
                          type="button"
                          disabled={applyingUpdate}
                          onClick={() => void applyAppUpdate()}
                          className="rounded-full bg-[var(--green-primary)] px-4 py-1.5 text-[12px] font-bold text-white transition active:scale-95 disabled:opacity-50"
                        >
                          {applyingUpdate ? "Updating..." : "Update"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={checkingUpdate}
                          onClick={() => void checkForAppUpdate()}
                          className="rounded-full bg-[var(--bg-subtle)] px-4 py-1.5 text-[12px] font-bold text-[var(--text-primary)] transition active:scale-95 disabled:opacity-50"
                        >
                          {checkingUpdate ? "Checking..." : "Check"}
                        </button>
                      )}
                    </div>
                    {updateMessage && (
                      <p className="mt-2.5 pl-12 text-[12px] font-medium text-[var(--text-secondary)]">
                        {updateMessage}
                      </p>
                    )}
                  </div>

                  {canInstallPwa && (
                    <button
                      type="button"
                      onClick={() => void promptInstall()}
                      className="flex w-full items-center justify-between px-4 py-3.5 text-left transition active:opacity-75"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-xs">
                          <InstallIcon />
                        </span>
                        <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                          Install App
                        </span>
                      </div>
                      <ChevronRightIcon className="text-[var(--text-muted)]" />
                    </button>
                  )}

                  {(openingReminderEnabled || closingReminderEnabled) && (
                    <button
                      type="button"
                      onClick={() => void handleTestReminder()}
                      className="flex w-full items-center justify-between px-4 py-3.5 text-left transition active:opacity-75"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500 text-white shadow-xs">
                          <SparkBellIcon />
                        </span>
                        <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                          Test Notification
                        </span>
                      </div>
                      <span className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[12px] font-bold text-[var(--text-primary)]">
                        Send
                      </span>
                    </button>
                  )}

                  <div className="flex items-center justify-between px-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-white shadow-xs dark:bg-zinc-200 dark:text-zinc-900">
                        <ExportIcon />
                      </span>
                      <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                        Export Ledger
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleExportCsv}
                        className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[12px] font-bold text-[var(--text-primary)] transition active:scale-95"
                      >
                        CSV
                      </button>
                      <button
                        type="button"
                        onClick={handleExportJson}
                        className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[12px] font-bold text-[var(--text-primary)] transition active:scale-95"
                      >
                        JSON
                      </button>
                    </div>
                  </div>
                </div>

                {/* Bottom Actions */}
                <div className="space-y-3 pt-3">
                  <button
                    type="button"
                    disabled={signingOut}
                    onClick={() => void handleLogOut()}
                    className="h-12 w-full rounded-full bg-red-500/10 text-[14px] font-bold text-red-600 transition active:scale-[0.98] disabled:opacity-50 dark:text-red-400"
                  >
                    {signingOut ? "Logging out..." : "Log Out"}
                  </button>

                </div>
              </main>
            </>
          ) : (
            /* Store Details & Hours Editor */
            <form
              onSubmit={handleSaveStore}
              className="flex flex-1 flex-col justify-between px-6 pt-6 pb-8"
            >
              <div>
                <header className="flex items-center justify-between pb-6">
                  <button
                    type="button"
                    onClick={() => setView("menu")}
                    aria-label="Back to settings"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] transition active:scale-90"
                  >
                    <BackArrowIcon />
                  </button>
                </header>

                <h1 className="text-[26px] leading-tight font-bold tracking-tight">
                  Store details
                </h1>

                <div className="mt-7 space-y-6">
                  <div>
                    <label
                      htmlFor="store-name-input"
                      className="block text-[12px] font-semibold text-[var(--text-secondary)]"
                    >
                      Store Name
                    </label>
                    <input
                      id="store-name-input"
                      type="text"
                      required
                      maxLength={80}
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g. Amina Provisions"
                      autoFocus
                      className="mt-2 h-12 w-full rounded-full border border-[var(--border-dashed)] bg-[var(--bg-surface)] px-4 text-[15px] font-semibold text-[var(--text-primary)] outline-none transition focus:border-[var(--green-primary)]"
                    />
                  </div>

                  <div>
                    <span className="block text-[12px] font-semibold text-[var(--text-secondary)]">
                      Store Type
                    </span>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {STORE_TYPES.map((option) => {
                        const active = businessType === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => setBusinessType(option.id)}
                            className={`rounded-full px-3.5 py-2 text-[12px] font-bold transition active:scale-95 ${
                              active
                                ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                                : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                            }`}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="store-open-time"
                        className="block text-[12px] font-semibold text-[var(--text-secondary)]"
                      >
                        Opens
                      </label>
                      <input
                        id="store-open-time"
                        type="time"
                        value={formatTimeLabelTo24hInput(openingTime)}
                        onChange={(e) =>
                          setOpeningTime(
                            format24hInputToTimeLabel(e.target.value),
                          )
                        }
                        className="mt-2 h-12 w-full rounded-full border border-[var(--border-dashed)] bg-[var(--bg-surface)] px-4 text-[14px] font-bold text-[var(--text-primary)] outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="store-close-time"
                        className="block text-[12px] font-semibold text-[var(--text-secondary)]"
                      >
                        Closes
                      </label>
                      <input
                        id="store-close-time"
                        type="time"
                        value={formatTimeLabelTo24hInput(closingTime)}
                        onChange={(e) =>
                          setClosingTime(
                            format24hInputToTimeLabel(e.target.value),
                          )
                        }
                        className="mt-2 h-12 w-full rounded-full border border-[var(--border-dashed)] bg-[var(--bg-surface)] px-4 text-[14px] font-bold text-[var(--text-primary)] outline-none"
                      />
                    </div>
                  </div>

                  {notice && (
                    <p className="rounded-2xl bg-red-500/10 px-3.5 py-2.5 text-[12px] font-semibold text-red-600 dark:text-red-400">
                      {notice}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="h-13 w-full rounded-full bg-[var(--cta-bg)] text-[15px] font-bold text-[var(--cta-fg)] transition active:scale-[0.98] disabled:opacity-50"
              >
                {savingProfile ? "Saving..." : "Save changes"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function BackArrowIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function ChevronRightIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

function UpdateIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
      <path d="M16 16h5v5" />
    </svg>
  );
}

function InstallIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
    </svg>
  );
}

function SparkBellIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

function ExportIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" x2="12" y1="3" y2="15" />
    </svg>
  );
}
