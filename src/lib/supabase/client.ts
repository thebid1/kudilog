import { createBrowserClient } from "@supabase/ssr";
import { getSupabasePublicEnv } from "./env";
import type { Database, KudilogSupabaseClient } from "./types";

export function createSupabaseBrowserClient(): KudilogSupabaseClient {
  const { url, anonKey } = getSupabasePublicEnv();
  return createBrowserClient<Database>(url, anonKey);
}
