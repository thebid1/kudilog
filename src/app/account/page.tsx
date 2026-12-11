import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountProfileCard } from "@/components/auth/AccountProfileCard";
import { UnauthorizedError } from "@/lib/data/errors";
import { getCurrentUserProfile } from "@/lib/data/profile";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-outer)] sm:py-4">
        <div className="mx-auto flex min-h-[100dvh] max-w-[430px] flex-col justify-center bg-[var(--bg-canvas)] px-6 text-[var(--text-primary)] sm:min-h-[calc(100dvh-2rem)] sm:rounded-[36px] sm:shadow-2xl">
          <div className="rounded-[24px] border border-dashed border-[var(--border-dashed)] bg-[var(--bg-surface)] p-6">
            <h1 className="text-xl font-bold">Supabase not configured</h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to{" "}
              <code>.env.local</code> to use authenticated shop accounts.
            </p>
            <Link
              href="/"
              className="mt-5 inline-flex h-11 items-center rounded-full bg-[var(--cta-bg)] px-5 text-sm font-bold text-[var(--cta-fg)]"
            >
              Back Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  let accountData: Awaited<ReturnType<typeof getCurrentUserProfile>>;
  try {
    const supabase = await createSupabaseServerClient();
    accountData = await getCurrentUserProfile(supabase);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/login?next=/account");
    }
    throw error;
  }

  return (
    <AccountProfileCard
      email={accountData.user.email ?? null}
      initialProfile={accountData.profile}
    />
  );
}
