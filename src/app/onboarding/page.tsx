import { redirect } from "next/navigation";
import { ProfileOnboardingClient } from "@/components/auth/ProfileOnboardingClient";
import { UnauthorizedError } from "@/lib/data/errors";
import { getCurrentUserProfile } from "@/lib/data/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  try {
    const supabase = await createSupabaseServerClient();
    const { profile } = await getCurrentUserProfile(supabase);
    if (profile) {
      redirect("/");
    }
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/login?next=/onboarding");
    }
    throw error;
  }

  return <ProfileOnboardingClient />;
}
