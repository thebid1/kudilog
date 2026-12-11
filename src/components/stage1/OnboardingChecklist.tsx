"use client";

import { useEffect, useState } from "react";
import type { StoreType } from "@/lib/supabase/types";

export interface OnboardingResult {
  businessName: string;
  businessType: StoreType;
  openingTime: string;
  closingTime: string;
}

interface OnboardingChecklistProps {
  onComplete: (result: OnboardingResult) => Promise<void>;
}

type ChecklistPhase = 0 | 1 | 2 | "preparing" | "ready";

const TOP_WASH_BY_PHASE: Record<0 | 1 | 2, string> = {
  0: "radial-gradient(120% 52% at 50% 0%, rgba(16, 185, 129, 0.45) 0%, rgba(16, 185, 129, 0.14) 55%, rgba(16, 185, 129, 0) 100%)",
  1: "radial-gradient(120% 52% at 50% 0%, rgba(5, 150, 105, 0.45) 0%, rgba(52, 211, 153, 0.14) 55%, rgba(16, 185, 129, 0) 100%)",
  2: "radial-gradient(120% 52% at 50% 0%, rgba(13, 148, 136, 0.44) 0%, rgba(45, 212, 191, 0.14) 55%, rgba(13, 148, 136, 0) 100%)",
};

const STORE_TYPES: Array<{ id: StoreType; label: string }> = [
  { id: "provisions_retail", label: "Provisions / Retail" },
  { id: "pos_agent", label: "POS Agent" },
  { id: "food_drinks", label: "Food & Drinks" },
  { id: "beauty_pharmacy", label: "Beauty / Pharmacy" },
  { id: "other", label: "Other Shop" },
];

const OPENING_TIMES = ["7:00 AM", "8:00 AM", "9:00 AM", "10:00 AM"];
const CLOSING_TIMES = ["6:00 PM", "8:00 PM", "9:00 PM", "10:00 PM"];

export function OnboardingChecklist({ onComplete }: OnboardingChecklistProps) {
  const [phase, setPhase] = useState<ChecklistPhase>(0);
  const [businessName, setBusinessName] = useState("");
  const [businessType, setBusinessType] =
    useState<StoreType>("provisions_retail");
  const [openingTime, setOpeningTime] = useState("8:00 AM");
  const [closingTime, setClosingTime] = useState("8:00 PM");
  const [completionError, setCompletionError] = useState<string | null>(null);

  useEffect(() => {
    if (phase === "preparing") {
      const t = window.setTimeout(() => setPhase("ready"), 1150);
      return () => window.clearTimeout(t);
    }
    if (phase === "ready") {
      const t = window.setTimeout(() => {
        void onComplete({
          businessName: businessName.trim(),
          businessType,
          openingTime,
          closingTime,
        }).catch((error: unknown) => {
          setCompletionError(
            error instanceof Error
              ? error.message
              : "Could not save your shop profile.",
          );
          setPhase(2);
        });
      }, 950);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [phase, businessName, businessType, openingTime, closingTime, onComplete]);

  const isPreparingOrReady = phase === "preparing" || phase === "ready";
  const topWash =
    phase === 0 || phase === 1 || phase === 2
      ? TOP_WASH_BY_PHASE[phase]
      : undefined;

  return (
    <div
      className="relative flex h-[100dvh] flex-col overflow-hidden bg-[var(--bg-canvas)] px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] transition-all duration-500 sm:h-[calc(100dvh-2rem)]"
      style={topWash ? { backgroundImage: topWash } : undefined}
    >
      {/* Top Minimal Header */}
      <div
        className={`flex items-start justify-between transition-opacity duration-300 ${
          isPreparingOrReady ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
      >
        <p className="text-[13px] leading-tight font-semibold text-black/55 dark:text-white/65">
          Set up
          <br />
          your store
        </p>
      </div>

      {/* Progressive Vertical Checklist */}
      <div className="flex min-h-0 flex-1 flex-col justify-center space-y-4 py-3">
        {/* Step 0: Store Name */}
        <ChecklistRow
          active={phase === 0}
          icon={
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-sm font-bold text-white shadow-sm">
              ₦
            </span>
          }
          mutedIcon={<StoreGlyph />}
          title="Store Name"
          description="What customers and daily closeout summaries call your business."
        />

        {/* Step 1: Store Type */}
        <ChecklistRow
          active={phase === 1}
          icon={
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500 text-sm font-bold text-white shadow-sm">
              ▤
            </span>
          }
          mutedIcon={<TagGlyph />}
          title="Store Type"
          description="Pick the category that best matches how your shop runs."
        />

        {/* Step 2: Opening & Closing Hours */}
        <ChecklistRow
          active={phase === 2}
          icon={
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-600 text-sm font-bold text-white shadow-sm">
              ◷
            </span>
          }
          mutedIcon={<ClockGlyph />}
          title="Opening & Closing Hours"
          description="Used to remind you when it's time to open and close your shop count."
        />

        {/* Phase 3 & 4: Preparing -> Ready */}
        {isPreparingOrReady && (
          <div className="animate-fade-up flex items-start gap-3.5 pt-1">
            {phase === "preparing" ? (
              <span
                className="animate-spin-slow mt-0.5 h-7 w-7 shrink-0 rounded-full border-[2.5px] border-dashed border-[var(--green-bright)]"
                aria-hidden="true"
              />
            ) : (
              <span
                className="animate-check-pop mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--green-glow)] text-sm font-bold text-white shadow-[0_0_20px_rgba(34,197,94,0.45)]"
                aria-hidden="true"
              >
                ✓
              </span>
            )}
            <div>
              <h2 className="text-[22px] leading-tight font-bold tracking-tight text-[var(--text-primary)]">
                {phase === "preparing"
                  ? "Setting up your ledger"
                  : "Your ledger is ready!"}
              </h2>
              <p className="mt-1 text-[15px] leading-snug text-[var(--text-secondary)]">
                {phase === "preparing"
                  ? "Hold tight while we get your shop workspace ready."
                  : "You now have a clean place for your daily cash & credit."}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Interactive Input / Pill Controls */}
      <div className="shrink-0 pt-3">
        {phase === 0 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!businessName.trim()) return;
              setCompletionError(null);
              setPhase(1);
            }}
            className="animate-fade-up"
          >
            <div className="flex h-14 items-center rounded-full border border-[var(--border-dashed)] bg-[var(--bg-surface)] pr-2 pl-5 shadow-xs transition focus-within:border-[var(--green-primary)]">
              <input
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Enter your store name"
                autoFocus
                className="flex-1 bg-transparent text-[15px] font-semibold text-[var(--text-primary)] outline-none placeholder:font-medium placeholder:text-[var(--text-muted)]"
              />
              <button
                type="submit"
                aria-label="Continue to store type"
                className={`flex h-10 w-10 items-center justify-center rounded-full text-base font-bold transition active:scale-90 ${
                  businessName.trim()
                    ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                    : "bg-[var(--bg-subtle)] text-[var(--text-muted)]"
                }`}
              >
                →
              </button>
            </div>
          </form>
        )}

        {phase === 1 && (
          <div className="animate-fade-up space-y-3">
            <div className="flex flex-wrap gap-2">
              {STORE_TYPES.map((option) => {
                const selected = businessType === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setBusinessType(option.id)}
                    className={`rounded-full px-4 py-2.5 text-[13px] font-bold transition active:scale-95 ${
                      selected
                        ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "border border-[var(--border-dashed)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setPhase(2)}
              className="h-13 w-full rounded-full bg-[var(--cta-bg)] text-[15px] font-bold text-[var(--cta-fg)] transition active:scale-[0.98]"
            >
              Continue
            </button>
          </div>
        )}

        {phase === 2 && (
          <div className="animate-fade-up space-y-3.5">
            {completionError && (
              <p
                role="alert"
                className="rounded-2xl bg-red-500/10 px-4 py-2.5 text-[13px] font-semibold text-red-600 dark:text-red-400"
              >
                {completionError}
              </p>
            )}
            <div>
              <p className="mb-1.5 text-[11px] font-bold tracking-wide text-[var(--text-muted)] uppercase">
                Opening time
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {OPENING_TIMES.map((time) => {
                  const selected = openingTime === time;
                  return (
                    <button
                      key={time}
                      type="button"
                      onClick={() => setOpeningTime(time)}
                      className={`h-10 rounded-full text-[11px] font-bold transition active:scale-95 ${
                        selected
                          ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                          : "border border-[var(--border-dashed)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {time}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-bold tracking-wide text-[var(--text-muted)] uppercase">
                Closing time
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {CLOSING_TIMES.map((time) => {
                  const selected = closingTime === time;
                  return (
                    <button
                      key={time}
                      type="button"
                      onClick={() => setClosingTime(time)}
                      className={`h-10 rounded-full text-[11px] font-bold transition active:scale-95 ${
                        selected
                          ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                          : "border border-[var(--border-dashed)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {time}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPhase("preparing")}
              className="h-13 w-full rounded-full bg-[var(--cta-bg)] text-[15px] font-bold text-[var(--cta-fg)] transition active:scale-[0.98]"
            >
              Finish setup
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

interface ChecklistRowProps {
  active: boolean;
  icon: React.ReactNode;
  mutedIcon: React.ReactNode;
  title: string;
  description: string;
}

function ChecklistRow({
  active,
  icon,
  mutedIcon,
  title,
  description,
}: ChecklistRowProps) {
  if (!active) {
    return (
      <div className="flex items-center gap-3.5 opacity-45 transition-opacity duration-300">
        <span className="flex h-7 w-7 items-center justify-center text-[var(--text-muted)]">
          {mutedIcon}
        </span>
        <span className="text-[19px] font-semibold tracking-tight text-[var(--text-secondary)]">
          {title}
        </span>
      </div>
    );
  }

  return (
    <div className="animate-fade-up space-y-2.5">
      {icon}
      <h2 className="text-[28px] leading-tight font-bold tracking-tight text-[var(--text-primary)]">
        {title}
      </h2>
      <p className="max-w-[290px] text-[15px] leading-snug text-[var(--text-secondary)]">
        {description}
      </p>
    </div>
  );
}

function StoreGlyph() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 9l1-5h16l1 5" />
      <path d="M5 9v11h14V9" />
    </svg>
  );
}

function TagGlyph() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
      <circle cx="7" cy="7" r="1.5" />
    </svg>
  );
}

function ClockGlyph() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}
