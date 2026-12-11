"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  format24hInputToTimeLabel,
  formatTimeLabelTo24hInput,
} from "@/lib/pwa/reminders";
import type { BusinessProfileRow, StoreType } from "@/lib/supabase/types";

const STORE_TYPES: Array<{ id: StoreType; label: string }> = [
  { id: "provisions_retail", label: "Provisions / Retail" },
  { id: "pos_agent", label: "POS Agent" },
  { id: "food_drinks", label: "Food & Drinks" },
  { id: "beauty_pharmacy", label: "Beauty / Pharmacy" },
  { id: "other", label: "Other Shop" },
];

interface AccountProfileCardProps {
  email: string | null;
  initialProfile: BusinessProfileRow | null;
}

export function AccountProfileCard({
  email,
  initialProfile,
}: AccountProfileCardProps) {
  const router = useRouter();
  const [businessName, setBusinessName] = useState(
    initialProfile?.business_name ?? "",
  );
  const [businessType, setBusinessType] = useState<StoreType>(
    initialProfile?.business_type ?? "provisions_retail",
  );
  const [openingTime, setOpeningTime] = useState(
    initialProfile?.opening_time ?? "8:00 AM",
  );
  const [closingTime, setClosingTime] = useState(
    initialProfile?.closing_time ?? "8:00 PM",
  );
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName,
          businessType,
          openingTime,
          closingTime,
          onboardingCompleted: true,
        }),
      });
      const json = (await res.json()) as {
        profile?: BusinessProfileRow;
        error?: string;
      };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error ?? "Could not save profile.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: "Shop profile saved to your tenant-isolated account.",
      });
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error saving profile." });
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/signout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="h-[100dvh] overflow-hidden bg-[var(--bg-outer)] sm:py-4">
      <div className="mx-auto flex h-full max-w-[430px] flex-col overflow-hidden bg-[var(--bg-canvas)] px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-[var(--text-primary)] sm:h-[calc(100dvh-2rem)] sm:rounded-[36px] sm:shadow-2xl">
        <header className="flex items-center justify-between">
          <Link
            href="/"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-sm font-bold text-[var(--text-primary)] transition active:scale-90"
            aria-label="Back to home"
          >
            ←
          </Link>
          <span className="rounded-full bg-[var(--green-soft)] px-3 py-1 text-[11px] font-bold text-[var(--green-primary)]">
            Authenticated
          </span>
        </header>

        <main className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain py-6">
          <div>
            <p className="text-[13px] font-semibold text-[var(--text-secondary)]">
              Shop Account
            </p>
            <h1 className="mt-1 text-[28px] leading-tight font-bold tracking-tight">
              {initialProfile?.business_name ?? "Complete your shop profile"}
            </h1>
            <p className="mt-1.5 text-[14px] text-[var(--text-secondary)]">
              Signed in as{" "}
              <span className="font-semibold text-[var(--text-primary)]">
                {email ?? "Authenticated user"}
              </span>
            </p>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="rounded-[24px] border border-dashed border-[var(--border-dashed)] bg-[var(--bg-surface)] p-5 space-y-4">
              <div>
                <label
                  htmlFor="shop-name"
                  className="block text-xs font-bold tracking-wide text-[var(--text-secondary)] uppercase"
                >
                  Business Name
                </label>
                <input
                  id="shop-name"
                  type="text"
                  required
                  maxLength={80}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. Amina Provisions"
                  className="mt-2 h-12 w-full rounded-full border border-[var(--border-dashed)] bg-[var(--bg-canvas)] px-4 text-[15px] font-semibold text-[var(--text-primary)] outline-none transition focus:border-[var(--green-primary)]"
                />
              </div>

              <div>
                <span className="block text-xs font-bold tracking-wide text-[var(--text-secondary)] uppercase">
                  Store Type
                </span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {STORE_TYPES.map((option) => {
                    const selected = businessType === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setBusinessType(option.id)}
                        className={`rounded-full px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
                          selected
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

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="account-open-time"
                    className="block text-xs font-bold tracking-wide text-[var(--text-secondary)] uppercase"
                  >
                    Opens
                  </label>
                  <input
                    id="account-open-time"
                    type="time"
                    value={formatTimeLabelTo24hInput(openingTime)}
                    onChange={(e) =>
                      setOpeningTime(format24hInputToTimeLabel(e.target.value))
                    }
                    className="mt-1.5 h-11 w-full rounded-full border border-[var(--border-dashed)] bg-[var(--bg-canvas)] px-3.5 text-[13px] font-bold text-[var(--text-primary)] outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="account-close-time"
                    className="block text-xs font-bold tracking-wide text-[var(--text-secondary)] uppercase"
                  >
                    Closes
                  </label>
                  <input
                    id="account-close-time"
                    type="time"
                    value={formatTimeLabelTo24hInput(closingTime)}
                    onChange={(e) =>
                      setClosingTime(format24hInputToTimeLabel(e.target.value))
                    }
                    className="mt-1.5 h-11 w-full rounded-full border border-[var(--border-dashed)] bg-[var(--bg-canvas)] px-3.5 text-[13px] font-bold text-[var(--text-primary)] outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-secondary)]">
                  Ledger Currency
                </span>
                <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 font-bold text-[var(--text-primary)]">
                  NGN (₦)
                </span>
              </div>
            </div>

            {feedback && (
              <p
                role="status"
                className={`rounded-2xl px-4 py-2.5 text-[13px] font-semibold ${
                  feedback.type === "success"
                    ? "bg-[var(--green-soft)] text-[var(--green-primary)]"
                    : "bg-red-500/10 text-red-600 dark:text-red-400"
                }`}
              >
                {feedback.text}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="h-14 w-full rounded-full bg-[var(--cta-bg)] text-[15px] font-bold text-[var(--cta-fg)] shadow-sm transition active:scale-[0.98] disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Shop Profile"}
            </button>
          </form>
        </main>

        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="h-12 w-full rounded-full border border-[var(--border-dashed)] text-[14px] font-bold text-[var(--text-secondary)] transition active:scale-[0.98]"
        >
          {signingOut ? "Signing out..." : "Sign out"}
        </button>
      </div>
    </div>
  );
}
