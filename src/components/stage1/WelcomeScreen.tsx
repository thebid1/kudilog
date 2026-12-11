"use client";

import Link from "next/link";
import { useState } from "react";
import { KudilogMark } from "./KudilogMark";

const INTRO_STEPS = [
  {
    eyebrow: "A clearer close",
    title: "Know what came in today.",
    description:
      "Record your closing cash and POS balance, then see today's sales at a glance.",
    glyph: "₦",
    color: "#059669",
    detail: "Cash  +  POS",
  },
  {
    eyebrow: "Every outflow, accounted for",
    title: "See where money went.",
    description:
      "Tag restock and other spending as you close. Kudilog works out your daily totals.",
    glyph: "↗",
    color: "#EA580C",
    detail: "Restock  ·  Other",
  },
  {
    eyebrow: "Credit without the guesswork",
    title: "Keep track of who owes.",
    description:
      "Log goods sold on credit, cash loans, and repayments in one simple customer book.",
    glyph: "⇄",
    color: "#7C3AED",
    detail: "Given  −  Repaid",
  },
  {
    eyebrow: "Your shop, made clearer",
    title: "Understand your progress.",
    description:
      "Follow sales, spending, profit, and your cash-versus-credit position over time.",
    glyph: "%",
    color: "#0D9488",
    detail: "Sales  ·  Profit  ·  Trends",
  },
] as const;

export function WelcomeScreen() {
  const [activeStep, setActiveStep] = useState(0);
  const step = INTRO_STEPS[activeStep]!;
  const isLastStep = activeStep === INTRO_STEPS.length - 1;

  return (
    <main className="relative flex h-[100dvh] flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] sm:h-[calc(100dvh-2rem)]">
      <header className="relative z-10 flex shrink-0 items-center justify-between px-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <Link
          href="/"
          aria-label="Kudilog home"
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-subtle)]"
        >
          <KudilogMark size={21} />
        </Link>
        <Link
          href="/login"
          className="rounded-full bg-[var(--bg-subtle)] px-3 py-1.5 text-[12px] font-semibold text-[var(--text-secondary)] transition active:scale-95"
        >
          Sign in
        </Link>
      </header>

      <section
        aria-live="polite"
        className="relative z-10 flex min-h-0 flex-1 flex-col justify-center overflow-y-auto overscroll-contain px-6 pb-5 pt-5"
      >
        <div className="mx-auto flex w-full max-w-sm flex-col items-center text-center">
          <div className="relative mb-10 flex h-52 w-52 items-center justify-center rounded-[42px] bg-[var(--bg-subtle)]">
            <div
              className="absolute inset-5 rounded-[34px] opacity-15 blur-xl"
              style={{ backgroundColor: step.color }}
              aria-hidden="true"
            />
            <div
              className="relative flex h-24 w-24 items-center justify-center rounded-[30px] text-4xl font-bold text-white shadow-lg"
              style={{ backgroundColor: step.color }}
              aria-hidden="true"
            >
              {step.glyph}
            </div>
            <span className="absolute bottom-5 rounded-full border border-[var(--border-dashed)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-bold text-[var(--text-secondary)] shadow-sm">
              {step.detail}
            </span>
          </div>

          <p className="text-[12px] font-bold tracking-[0.16em] text-[var(--green-primary)] uppercase">
            {step.eyebrow}
          </p>
          <h1 className="mt-3 max-w-[330px] text-[32px] leading-[1.08] font-bold tracking-tight">
            {step.title}
          </h1>
          <p className="mt-3 max-w-[315px] text-[15px] leading-relaxed text-[var(--text-secondary)]">
            {step.description}
          </p>
        </div>
      </section>

      <footer
        className="relative z-10 shrink-0 px-6 pt-5 pb-[max(1rem,env(safe-area-inset-bottom))]"
        style={{
          background:
            "radial-gradient(135% 110% at 50% 100%, #047857 0%, #10B981 48%, rgba(16,185,129,0) 100%)",
        }}
      >
        <div className="mx-auto max-w-sm">
          <div
            className="mb-6 flex justify-center gap-2"
            aria-label={`Step ${activeStep + 1} of ${INTRO_STEPS.length}`}
          >
            {INTRO_STEPS.map((item, index) => (
              <span
                key={item.eyebrow}
                className={`h-1.5 rounded-full transition-all ${
                  index === activeStep ? "w-7 bg-white" : "w-1.5 bg-white/45"
                }`}
              />
            ))}
          </div>

          <div className="flex gap-3">
            {activeStep > 0 && (
              <button
                type="button"
                onClick={() => setActiveStep((current) => current - 1)}
                aria-label="Previous introduction step"
                className="h-[54px] w-[54px] shrink-0 rounded-full border border-white/50 text-xl font-semibold text-white transition active:scale-95"
              >
                ←
              </button>
            )}
            {isLastStep ? (
              <div className="flex-1 space-y-3">
                <Link
                  href="/login?mode=signup"
                  className="flex h-[54px] w-full items-center justify-center rounded-full bg-white text-[15px] font-bold text-[#0B0E11] shadow-sm transition active:scale-[0.98]"
                >
                  Create account
                </Link>
                <p className="text-center text-[13px] font-medium text-white/85">
                  Already have an account?{" "}
                  <Link
                    href="/login"
                    className="font-bold text-white underline underline-offset-2"
                  >
                    Sign in
                  </Link>
                </p>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setActiveStep((current) => current + 1)}
                className="h-[54px] flex-1 rounded-full bg-white text-[15px] font-bold text-[#0B0E11] shadow-sm transition active:scale-[0.98]"
              >
                Continue
              </button>
            )}
          </div>
        </div>
      </footer>
    </main>
  );
}
