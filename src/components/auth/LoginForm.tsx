"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { KudilogMark } from "@/components/stage1/KudilogMark";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { sanitizeNextPath } from "@/lib/supabase/proxy";

interface LoginFormProps {
  supabaseConfigured: boolean;
  nextPath?: string;
  initialMode?: "signin" | "signup";
  initialError?: string;
}

export function LoginForm({
  supabaseConfigured,
  nextPath,
  initialMode = "signin",
  initialError,
}: LoginFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError ?? null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState(false);
  const [existingAccount, setExistingAccount] = useState(false);

  const safeNext = sanitizeNextPath(
    mode === "signup" ? "/onboarding" : (nextPath ?? "/"),
  );

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supabaseConfigured) return;

    setErrorMsg(null);
    setInfoMsg(null);
    setUnverifiedEmail(false);
    setExistingAccount(false);
    setLoading(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const trimmedEmail = email.trim();

      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) {
          if (error.code === "email_not_confirmed") {
            setUnverifiedEmail(true);
            setErrorMsg(
              "Verify your email before signing in. Resend the confirmation email to continue.",
            );
          } else {
            setErrorMsg(error.message);
          }
          return;
        }
        router.push(safeNext);
        router.refresh();
      } else {
        const callbackUrl = new URL("/auth/callback", window.location.origin);
        callbackUrl.searchParams.set("next", "/onboarding");
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: { emailRedirectTo: callbackUrl.toString() },
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        if (data.user && data.user.identities?.length === 0) {
          setExistingAccount(true);
          setErrorMsg("An account with this email already exists. Sign in instead.");
          return;
        }
        if (data.session) {
          router.push(safeNext);
          router.refresh();
        } else {
          setAwaitingConfirmation(true);
          setInfoMsg(null);
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Authentication failed.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleResendConfirmation() {
    if (!supabaseConfigured) return;

    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      callbackUrl.searchParams.set("next", "/onboarding");
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
        options: { emailRedirectTo: callbackUrl.toString() },
      });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      setAwaitingConfirmation(true);
      setInfoMsg("A fresh confirmation link is on its way.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not resend the confirmation email.",
      );
    } finally {
      setLoading(false);
    }
  }

  function changeAuthMode(nextMode: "signin" | "signup") {
    setMode(nextMode);
    setAwaitingConfirmation(false);
    setUnverifiedEmail(false);
    setExistingAccount(false);
    setErrorMsg(null);
    setInfoMsg(null);
  }

  return (
    <div className="h-[100dvh] overflow-hidden bg-[var(--bg-outer)] sm:py-4">
      <div
        className="relative mx-auto flex h-full max-w-[430px] flex-col overflow-hidden bg-[var(--bg-canvas)] px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-[var(--text-primary)] sm:h-[calc(100dvh-2rem)] sm:rounded-[36px] sm:shadow-2xl"
        style={{
          backgroundImage:
            "radial-gradient(120% 48% at 50% 0%, rgba(16, 185, 129, 0.36) 0%, rgba(16, 185, 129, 0.1) 54%, rgba(16, 185, 129, 0) 100%)",
        }}
      >
        {/* Top Row */}
        <div className="flex items-center">
          <Link
            href="/"
            aria-label="Back to home"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/10 text-sm font-bold text-[var(--text-primary)] transition active:scale-90 dark:bg-white/15"
          >
            ←
          </Link>
        </div>

        {/* Main Form Section */}
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain py-6">
          <div className="space-y-2.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--cta-bg)] text-[var(--cta-fg)] shadow-sm">
              <KudilogMark size={24} />
            </div>
            <h1 className="text-[28px] leading-tight font-bold tracking-tight">
              {mode === "signin" ? "Sign in to Kudilog" : "Create your account"}
            </h1>
            <p className="text-[15px] leading-snug text-[var(--text-secondary)]">
              {mode === "signin"
                ? "Access your shop's daily cash, POS & credit ledger."
                : "Keep your daily closeouts backed up and isolated to your shop."}
            </p>
          </div>

          {!supabaseConfigured ? (
            <div className="rounded-[24px] border border-dashed border-[var(--border-dashed)] bg-[var(--bg-surface)] p-5 text-sm">
              <p className="font-bold text-[var(--text-primary)]">
                Supabase env vars not set yet
              </p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                Copy <code className="font-semibold">.env.example</code> to{" "}
                <code className="font-semibold">.env.local</code> and add{" "}
                <code className="font-semibold">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
                and{" "}
                <code className="font-semibold">
                  NEXT_PUBLIC_SUPABASE_ANON_KEY
                </code>{" "}
                to enable live auth.
              </p>
            </div>
          ) : awaitingConfirmation ? (
            <div className="space-y-5 rounded-[28px] border border-[var(--border-dashed)] bg-[var(--bg-surface)] p-5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--green-soft)] text-xl text-[var(--green-primary)]">
                <MailGlyph />
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                  One last step
                </h2>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  We sent a link to{" "}
                  <span className="font-semibold text-[var(--text-primary)]">
                    {email.trim()}
                  </span>
                  . Open it to confirm your email and set up your shop.
                </p>
              </div>
              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-2xl bg-red-500/10 px-4 py-2.5 text-[13px] font-semibold text-red-600 dark:text-red-400"
                >
                  {errorMsg}
                </p>
              )}

              {infoMsg && (
                <p
                  role="status"
                  className="rounded-2xl bg-[var(--green-soft)] px-4 py-2.5 text-[13px] font-semibold text-[var(--green-primary)]"
                >
                  {infoMsg}
                </p>
              )}

              <button
                type="button"
                onClick={() => void handleResendConfirmation()}
                disabled={loading}
                className="h-12 w-full rounded-full bg-[var(--cta-bg)] text-sm font-bold text-[var(--cta-fg)] shadow-sm transition active:scale-[0.98] disabled:opacity-60"
              >
                {loading ? "Sending..." : "Resend confirmation email"}
              </button>
              <div className="text-center text-[13px]">
                <button
                  type="button"
                  onClick={() => changeAuthMode("signin")}
                  className="font-semibold text-[var(--text-secondary)]"
                >
                  Return to sign in
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Mode Switcher */}
              <div className="grid grid-cols-2 rounded-full bg-[var(--bg-subtle)] p-1">
                <button
                  type="button"
                  onClick={() => changeAuthMode("signin")}
                  className={`h-9 rounded-full text-[13px] font-bold transition ${
                    mode === "signin"
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => changeAuthMode("signup")}
                  className={`h-9 rounded-full text-[13px] font-bold transition ${
                    mode === "signup"
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  Create account
                </button>
              </div>

              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="h-14 w-full rounded-full border border-[var(--border-dashed)] bg-[var(--bg-surface)] px-5 text-[15px] font-semibold text-[var(--text-primary)] outline-none transition focus:border-[var(--green-primary)]"
              />

              <input
                type="password"
                required
                minLength={6}
                autoComplete={
                  mode === "signin" ? "current-password" : "new-password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min. 6 characters)"
                className="h-14 w-full rounded-full border border-[var(--border-dashed)] bg-[var(--bg-surface)] px-5 text-[15px] font-semibold text-[var(--text-primary)] outline-none transition focus:border-[var(--green-primary)]"
              />

              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-2xl bg-red-500/10 px-4 py-2.5 text-[13px] font-semibold text-red-600 dark:text-red-400"
                >
                  {errorMsg}
                </p>
              )}

              {unverifiedEmail && (
                <button
                  type="button"
                  onClick={() => void handleResendConfirmation()}
                  disabled={loading}
                  className="w-full text-left text-[13px] font-bold text-[var(--green-primary)] disabled:opacity-60"
                >
                  {loading ? "Sending..." : "Resend confirmation email"}
                </button>
              )}

              {existingAccount && (
                <button
                  type="button"
                  onClick={() => changeAuthMode("signin")}
                  className="w-full text-left text-[13px] font-bold text-[var(--green-primary)]"
                >
                  Go to sign in
                </button>
              )}

              {infoMsg && (
                <p
                  role="status"
                  className="rounded-2xl bg-[var(--green-soft)] px-4 py-2.5 text-[13px] font-semibold text-[var(--green-primary)]"
                >
                  {infoMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="h-14 w-full rounded-full bg-[var(--cta-bg)] text-[15px] font-bold text-[var(--cta-fg)] shadow-sm transition active:scale-[0.98] disabled:opacity-60"
              >
                {loading
                  ? "Please wait..."
                  : mode === "signin"
                    ? "Sign in"
                    : "Create account"}
              </button>
            </form>
          )}
        </div>

      </div>
    </div>
  );
}

function MailGlyph() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  );
}
