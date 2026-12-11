import { LoginForm } from "@/components/auth/LoginForm";
import { isSupabaseConfigured } from "@/lib/supabase/env";

interface LoginPageProps {
  searchParams: Promise<{ next?: string; error?: string; mode?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const initialError =
    params.error === "auth_callback_failed"
      ? "Email confirmation could not be completed. Please try signing in again."
      : params.error === "supabase_not_configured"
        ? "Configure the Supabase project URL and publishable key to use Kudilog."
        : undefined;

  return (
    <LoginForm
      supabaseConfigured={isSupabaseConfigured()}
      nextPath={params.next}
      initialMode={params.mode === "signup" ? "signup" : "signin"}
      initialError={initialError}
    />
  );
}
