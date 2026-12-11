import type { User } from "@supabase/supabase-js";
import { z } from "zod";
import type {
  BusinessProfileRow,
  KudilogSupabaseClient,
} from "@/lib/supabase/types";
import { UnauthorizedError, ValidationError } from "./errors";

export const StoreTypeSchema = z.enum([
  "provisions_retail",
  "pos_agent",
  "food_drinks",
  "beauty_pharmacy",
  "other",
]);

export const BusinessProfileUpsertSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(1, "Business name is required")
    .max(80, "Business name must be 80 characters or fewer"),
  businessType: StoreTypeSchema.optional(),
  openingTime: z
    .string()
    .trim()
    .min(1, "Opening time is required")
    .max(20, "Opening time is too long")
    .optional(),
  closingTime: z
    .string()
    .trim()
    .min(1, "Closing time is required")
    .max(20, "Closing time is too long")
    .optional(),
  onboardingCompleted: z.boolean().optional(),
});

export type BusinessProfileUpsertInput = z.infer<
  typeof BusinessProfileUpsertSchema
>;

export async function requireAuthenticatedUser(
  supabase: KudilogSupabaseClient,
): Promise<User> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new UnauthorizedError();
  }

  return user;
}

export async function getCurrentUserProfile(
  supabase: KudilogSupabaseClient,
): Promise<{ user: User; profile: BusinessProfileRow | null }> {
  const user = await requireAuthenticatedUser(supabase);

  const { data, error } = await supabase
    .from("business_profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load business profile: ${error.message}`);
  }

  return { user, profile: data };
}

export async function upsertBusinessProfile(
  supabase: KudilogSupabaseClient,
  rawInput: unknown,
): Promise<BusinessProfileRow> {
  const user = await requireAuthenticatedUser(supabase);

  const parsed = BusinessProfileUpsertSchema.safeParse(rawInput);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ValidationError(issue?.message ?? "Invalid business profile data");
  }

  const payload = {
    id: user.id,
    business_name: parsed.data.businessName,
    currency_code: "NGN" as const,
    ...(parsed.data.businessType !== undefined
      ? { business_type: parsed.data.businessType }
      : {}),
    ...(parsed.data.openingTime !== undefined
      ? { opening_time: parsed.data.openingTime }
      : {}),
    ...(parsed.data.closingTime !== undefined
      ? { closing_time: parsed.data.closingTime }
      : {}),
    ...(parsed.data.onboardingCompleted !== undefined
      ? { onboarding_completed: parsed.data.onboardingCompleted }
      : {}),
  };

  const { data, error } = await supabase
    .from("business_profiles")
    .upsert(payload, { onConflict: "id" })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(
      `Failed to save business profile: ${error?.message ?? "Unknown error"}`,
    );
  }

  return data;
}
