import { AppShell } from "@/components/stage1/AppShell";
import { WelcomeScreen } from "@/components/stage1/WelcomeScreen";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

interface HomePageProps {
  searchParams: Promise<{ tab?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  if (!isSupabaseConfigured()) {
    return <WelcomeScreen />;
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return <WelcomeScreen />;
  }

  const initialTab =
    params.tab === "analytics" || params.tab === "credits"
      ? params.tab
      : "home";

  return <AppShell initialTab={initialTab} />;
}
