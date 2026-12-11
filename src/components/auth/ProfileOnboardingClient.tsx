"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { OnboardingChecklist, type OnboardingResult } from "@/components/stage1/OnboardingChecklist";
import { applyHydratedProfile } from "@/lib/ledger/local-state";
import type { BusinessProfileRow } from "@/lib/supabase/types";

export function ProfileOnboardingClient() {
  const router = useRouter();

  const handleComplete = useCallback(
    async (result: OnboardingResult) => {
      const response = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          businessName: result.businessName,
          businessType: result.businessType,
          openingTime: result.openingTime,
          closingTime: result.closingTime,
          onboardingCompleted: true,
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | { profile?: BusinessProfileRow; error?: string }
        | null;
      if (!response.ok || !body?.profile) {
        throw new Error(body?.error ?? "Could not save your shop profile.");
      }

      applyHydratedProfile(body.profile);
      router.replace("/");
      router.refresh();
    },
    [router],
  );

  return <OnboardingChecklist onComplete={handleComplete} />;
}
