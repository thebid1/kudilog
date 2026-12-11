import { OpenDayPageClient } from "@/components/closeout/OpenDayPageClient";

interface OpenDayPageProps {
  searchParams: Promise<{ date?: string }>;
}

export default async function OpenDayPage({ searchParams }: OpenDayPageProps) {
  const params = await searchParams;
  return <OpenDayPageClient initialDate={params.date} />;
}
