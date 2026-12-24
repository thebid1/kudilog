"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  applyHydratedCloseouts,
  applyHydratedProfile,
  getLocalLedgerSnapshot,
  getTodayCalendarDate,
} from "@/lib/ledger/local-state";
import {
  getOfflineSyncEngine,
  type FlushResult,
  type SyncSnapshot,
} from "@/lib/offline";
import {
  dispatchShopNotification,
  evaluateDueReminder,
} from "@/lib/pwa/reminders";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { BusinessProfileRow } from "@/lib/supabase/types";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const REMINDER_LOG_STORAGE_KEY = "kudilog_reminder_log_v1";

interface ReminderLogState {
  lastOpenDate: string | null;
  lastCloseDate: string | null;
}

function readReminderLog(): ReminderLogState {
  if (typeof window === "undefined") {
    return { lastOpenDate: null, lastCloseDate: null };
  }
  try {
    const raw = window.localStorage.getItem(REMINDER_LOG_STORAGE_KEY);
    if (!raw) return { lastOpenDate: null, lastCloseDate: null };
    const parsed = JSON.parse(raw) as Partial<ReminderLogState>;
    return {
      lastOpenDate:
        typeof parsed.lastOpenDate === "string" ? parsed.lastOpenDate : null,
      lastCloseDate:
        typeof parsed.lastCloseDate === "string" ? parsed.lastCloseDate : null,
    };
  } catch {
    return { lastOpenDate: null, lastCloseDate: null };
  }
}

function writeReminderLog(next: ReminderLogState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(REMINDER_LOG_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

interface OfflineSyncContextValue {
  snapshot: SyncSnapshot;
  triggerManualSync: () => Promise<FlushResult>;
  canInstallPwa: boolean;
  promptInstall: () => Promise<void>;
  updateAvailable: boolean;
  checkingUpdate: boolean;
  applyingUpdate: boolean;
  updateMessage: string | null;
  checkForAppUpdate: () => Promise<void>;
  applyAppUpdate: () => Promise<void>;
}

const SERVER_SNAPSHOT: SyncSnapshot = {
  isOnline: true,
  syncStatus: "idle",
  pendingCount: 0,
  pendingItems: [],
  lastSyncedAt: null,
  lastError: null,
  hydrated: false,
  swReady: false,
};

const OfflineSyncContext = createContext<OfflineSyncContextValue | null>(null);

export function OfflineSyncProvider({ children }: { children: ReactNode }) {
  const engine = useMemo(() => getOfflineSyncEngine(), []);
  const snapshot = useSyncExternalStore(
    engine.subscribe,
    engine.getSnapshot,
    () => SERVER_SNAPSHOT,
  );
  const [deferredInstall, setDeferredInstall] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const swRegistrationRef = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function bootstrapOfflineLayer() {
      engine.setOnlineStatus(
        typeof navigator === "undefined" ? true : navigator.onLine !== false,
      );

      if (
        isSupabaseConfigured() &&
        typeof navigator !== "undefined" &&
        navigator.onLine !== false
      ) {
        void fetch("/api/profile", { credentials: "include" })
          .then(async (response) => {
            if (!response.ok) return null;
            return (await response.json()) as {
              profile?: BusinessProfileRow | null;
            };
          })
          .then((profileJson) => {
            if (profileJson?.profile && !cancelled) {
              applyHydratedProfile(profileJson.profile);
            }
          })
          .catch(() => {
            // Profile hydration is best-effort; cached profile remains available offline.
          });
      }

      const materialized = await engine.refreshFromStore();

      if (cancelled) return;
      applyHydratedCloseouts(materialized);

      if (
        typeof navigator !== "undefined" &&
        navigator.onLine !== false &&
        engine.getSnapshot().pendingCount > 0
      ) {
        await engine.flushQueue();
      }

      if (
        !cancelled &&
        isSupabaseConfigured() &&
        typeof navigator !== "undefined" &&
        navigator.onLine !== false
      ) {
        const syncRes = await fetch("/api/sync/closeouts", {
          credentials: "include",
        }).catch(() => null);

        if (cancelled) return;

        if (syncRes?.ok) {
          const syncJson = (await syncRes.json().catch(() => null)) as {
            closeouts?: unknown[];
          } | null;
          if (Array.isArray(syncJson?.closeouts)) {
            const merged = await engine.applyRemoteCloseouts(
              syncJson.closeouts as Parameters<
                typeof engine.applyRemoteCloseouts
              >[0],
            );
            if (!cancelled) {
              applyHydratedCloseouts(merged);
            }
          }
        }

      }
    }

    void bootstrapOfflineLayer().catch(() => {
      // Fail safely when browser storage is restricted
    });

    function checkAndSendDueReminder() {
      if (
        typeof Notification === "undefined" ||
        Notification.permission !== "granted"
      ) {
        return;
      }

      const state = getLocalLedgerSnapshot();
      const profile = state.profile;
      if (!profile || !profile.onboardingCompleted) return;

      const todayDate = getTodayCalendarDate();
      const todayEntry = state.closeouts.find(
        (c) => c.closeoutDate === todayDate,
      );
      const reminderLog = readReminderLog();

      const dueKind = evaluateDueReminder({
        now: new Date(),
        todayDate,
        openingTime: profile.openingTime ?? "8:00 AM",
        closingTime: profile.closingTime || "8:00 PM",
        openingReminderEnabled: Boolean(profile.openingReminderEnabled),
        closingReminderEnabled: Boolean(profile.closingReminderEnabled),
        isTodayOpened: Boolean(todayEntry),
        isTodayClosed: Boolean(todayEntry?.isDayClosed),
        lastOpenReminderDate: reminderLog.lastOpenDate,
        lastCloseReminderDate: reminderLog.lastCloseDate,
      });

      if (!dueKind) return;

      void dispatchShopNotification({
        kind: dueKind,
        businessName: profile.businessName,
        timeLabel:
          dueKind === "open"
            ? (profile.openingTime ?? "8:00 AM")
            : profile.closingTime,
      }).then((sent) => {
        if (!sent) return;
        const latest = readReminderLog();
        writeReminderLog({
          lastOpenDate:
            dueKind === "open" ? todayDate : latest.lastOpenDate,
          lastCloseDate:
            dueKind === "close" ? todayDate : latest.lastCloseDate,
        });
      });
    }

    checkAndSendDueReminder();
    const reminderInterval = window.setInterval(
      checkAndSendDueReminder,
      60 * 1000,
    );

    function handleOnline() {
      engine.setOnlineStatus(true);
      void engine.flushQueue();
    }

    function handleOffline() {
      engine.setOnlineStatus(false);
    }

    function handleBeforeInstallPrompt(event: Event) {
      event.preventDefault();
      setDeferredInstall(event as BeforeInstallPromptEvent);
    }

    function handleAppInstalled() {
      setDeferredInstall(null);
    }

    function handleSwMessage(event: MessageEvent) {
      if (
        event.data &&
        typeof event.data === "object" &&
        (event.data as { type?: string }).type === "KUDILOG_SYNC_REQUESTED"
      ) {
        void engine.flushQueue();
      }
    }

    function attachRegistrationListeners(reg: ServiceWorkerRegistration) {
      swRegistrationRef.current = reg;
      if (reg.waiting) {
        setUpdateAvailable(true);
        setUpdateMessage("A newer version of Kudilog is ready to install.");
      }

      reg.addEventListener("updatefound", () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (
            installing.state === "installed" &&
            navigator.serviceWorker.controller
          ) {
            setUpdateAvailable(true);
            setUpdateMessage("Update downloaded. Tap Update & Reload to apply.");
          }
        });
      });
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", handleSwMessage);

      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((registration) => {
          if (cancelled) return;
          engine.setServiceWorkerReady(Boolean(registration));
          attachRegistrationListeners(registration);
        })
        .catch(() => {
          if (!cancelled) {
            engine.setServiceWorkerReady(false);
          }
        });
    }

    return () => {
      cancelled = true;
      window.clearInterval(reminderInterval);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt,
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", handleSwMessage);
      }
    };
  }, [engine]);

  const triggerManualSync = useCallback(async () => {
    return engine.flushQueue({ manual: true });
  }, [engine]);

  const promptInstall = useCallback(async () => {
    if (!deferredInstall) return;
    await deferredInstall.prompt();
    const choice = await deferredInstall.userChoice;
    if (choice.outcome === "accepted") {
      setDeferredInstall(null);
    }
  }, [deferredInstall]);

  const checkForAppUpdate = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setUpdateMessage("Offline — connect to the internet to check for updates.");
      return;
    }

    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      setUpdateMessage("App updates are handled automatically on page refresh.");
      return;
    }

    setCheckingUpdate(true);
    setUpdateMessage(null);

    try {
      const reg =
        swRegistrationRef.current ??
        (await navigator.serviceWorker.getRegistration()) ??
        null;

      if (!reg) {
        setUpdateMessage("Offline cache not registered yet. Reload once online.");
        return;
      }

      swRegistrationRef.current = reg;
      await reg.update();

      if (reg.waiting) {
        setUpdateAvailable(true);
        setUpdateMessage("Update ready — tap Update & Reload to apply.");
      } else if (reg.installing) {
        setUpdateMessage("Downloading latest app bundle...");
      } else {
        setUpdateAvailable(false);
        setUpdateMessage("You're running the latest version of Kudilog.");
      }
    } catch {
      setUpdateMessage("Could not reach update check right now. Try again.");
    } finally {
      setCheckingUpdate(false);
    }
  }, []);

  const applyAppUpdate = useCallback(async () => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      window.location.reload();
      return;
    }

    setApplyingUpdate(true);
    const reg =
      swRegistrationRef.current ??
      (await navigator.serviceWorker.getRegistration()) ??
      null;

    if (reg?.waiting) {
      let reloaded = false;
      const onControllerChange = () => {
        if (reloaded) return;
        reloaded = true;
        navigator.serviceWorker.removeEventListener(
          "controllerchange",
          onControllerChange,
        );
        window.location.reload();
      };

      navigator.serviceWorker.addEventListener(
        "controllerchange",
        onControllerChange,
      );
      reg.waiting.postMessage({ type: "SKIP_WAITING" });

      // Fallback reload if controllerchange does not fire quickly
      window.setTimeout(() => {
        if (!reloaded) {
          reloaded = true;
          window.location.reload();
        }
      }, 1200);
      return;
    }

    window.location.reload();
  }, []);

  const value = useMemo<OfflineSyncContextValue>(
    () => ({
      snapshot,
      triggerManualSync,
      canInstallPwa: Boolean(deferredInstall),
      promptInstall,
      updateAvailable,
      checkingUpdate,
      applyingUpdate,
      updateMessage,
      checkForAppUpdate,
      applyAppUpdate,
    }),
    [
      snapshot,
      triggerManualSync,
      deferredInstall,
      promptInstall,
      updateAvailable,
      checkingUpdate,
      applyingUpdate,
      updateMessage,
      checkForAppUpdate,
      applyAppUpdate,
    ],
  );

  return (
    <OfflineSyncContext.Provider value={value}>
      {children}
    </OfflineSyncContext.Provider>
  );
}

export function useOfflineSync(): OfflineSyncContextValue {
  const ctx = useContext(OfflineSyncContext);
  if (!ctx) {
    return {
      snapshot: SERVER_SNAPSHOT,
      triggerManualSync: async () => ({
        syncedCount: 0,
        deduplicatedCount: 0,
        remainingCount: 0,
        skippedOffline: false,
        error: null,
      }),
      canInstallPwa: false,
      promptInstall: async () => {},
      updateAvailable: false,
      checkingUpdate: false,
      applyingUpdate: false,
      updateMessage: null,
      checkForAppUpdate: async () => {},
      applyAppUpdate: async () => {},
    };
  }
  return ctx;
}
