import { NewCreditPageClient } from "@/components/credits/NewCreditPageClient";

interface NewCreditPageProps {
  searchParams: Promise<{ date?: string; customer?: string; mode?: string }>;
}

export default async function NewCreditPage({
  searchParams,
}: NewCreditPageProps) {
  const params = await searchParams;
  return (
    <NewCreditPageClient
      initialDate={params.date}
      initialCustomer={params.customer}
      initialMode={params.mode}
    />
  );
}
