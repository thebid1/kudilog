import { CreditHistoryPageClient } from "@/components/credits/CreditHistoryPageClient";

interface CreditHistoryPageProps {
  searchParams: Promise<{ customer?: string }>;
}

export default async function CreditHistoryPage({
  searchParams,
}: CreditHistoryPageProps) {
  const params = await searchParams;
  return <CreditHistoryPageClient initialCustomer={params.customer} />;
}
