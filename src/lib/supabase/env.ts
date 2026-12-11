import { validatePublicRuntimeEnv } from "@/lib/security/env";

export interface SupabasePublicEnv {
  url: string;
  anonKey: string;
}

export function isSupabaseConfigured(): boolean {
  return validatePublicRuntimeEnv().supabaseConfigured;
}

export function getSupabasePublicEnv(): SupabasePublicEnv {
  const env = validatePublicRuntimeEnv();

  if (!env.supabaseConfigured || !env.supabaseUrl || !env.supabaseAnonKey) {
    throw new Error(
      "Supabase environment variables NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set.",
    );
  }

  return { url: env.supabaseUrl, anonKey: env.supabaseAnonKey };
}
