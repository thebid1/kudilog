import { CloseoutPageClient } from "@/components/closeout/CloseoutPageClient";

interface CloseoutPageProps {
  searchParams: Promise<{ date?: string; repay?: string }>;
}

export default async function CloseoutPage({
  searchParams,
}: CloseoutPageProps) {
  const params = await searchParams;
  return (
    <CloseoutPageClient
      initialDate={params.date}
      initialRepayCustomer={params.repay}
    />
  );
}
