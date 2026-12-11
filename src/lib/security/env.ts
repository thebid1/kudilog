import { z } from "zod";

const SupabaseUrlSchema = z
  .string()
  .url()
  .refine(
    (val) => {
      const parsed = new URL(val);
      return (
        parsed.protocol === "https:" ||
        (parsed.protocol === "http:" &&
          (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"))
      );
    },
    "NEXT_PUBLIC_SUPABASE_URL must use HTTPS (or http://localhost for local dev).",
  );

export const PublicRuntimeEnvSchema = z.object({
  appName: z.string().trim().min(1).max(40),
  defaultCurrency: z.literal("NGN"),
  supabaseConfigured: z.boolean(),
  supabaseUrl: SupabaseUrlSchema.optional(),
  supabaseAnonKey: z.string().trim().min(1).optional(),
});

export type ValidatedPublicEnv = z.infer<typeof PublicRuntimeEnvSchema>;

export function validatePublicRuntimeEnv(
  overrides?: Record<string, string | undefined>,
): ValidatedPublicEnv {
  const env = overrides ?? {
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
    NEXT_PUBLIC_DEFAULT_CURRENCY: process.env.NEXT_PUBLIC_DEFAULT_CURRENCY,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
  const appName = env.NEXT_PUBLIC_APP_NAME?.trim() || "Kudilog";
  const defaultCurrency = env.NEXT_PUBLIC_DEFAULT_CURRENCY?.trim() || "NGN";
  const rawUrl = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const rawAnon = env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (Boolean(rawUrl) !== Boolean(rawAnon)) {
    throw new Error(
      "Both NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set together.",
    );
  }

  return PublicRuntimeEnvSchema.parse({
    appName,
    defaultCurrency,
    supabaseConfigured: Boolean(rawUrl && rawAnon),
    supabaseUrl: rawUrl || undefined,
    supabaseAnonKey: rawAnon || undefined,
  });
}

export function getSanitizedDeploymentStatus(): {
  currency: "NGN";
  appName: string;
} {
  const env = validatePublicRuntimeEnv();

  return {
    currency: "NGN",
    appName: env.appName,
  };
}
