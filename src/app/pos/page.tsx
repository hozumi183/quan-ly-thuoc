import { requirePageUser } from "@/lib/auth";
import { getPosPageData } from "@/lib/services/sale-service";
import { PosClient } from "@/components/pos/pos-client";

export const dynamic = "force-dynamic";

export default async function PosPage() {
  await requirePageUser();
  const { medicines, recentInvoices } = await getPosPageData();

  return (
    <PosClient initialMedicines={medicines} initialInvoices={recentInvoices} />
  );
}
