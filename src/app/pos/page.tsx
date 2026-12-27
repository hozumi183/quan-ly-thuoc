import { requirePageUser } from "@/lib/auth";
import { getPosPageData } from "@/lib/services/sale-service";
import { getPharmacySetting } from "@/lib/services/settings-service";
import { PosClient } from "@/components/pos/pos-client";

export const dynamic = "force-dynamic";

export default async function PosPage() {
  const user = await requirePageUser();
  const [{ medicines, recentInvoices }, pharmacySetting] = await Promise.all([
    getPosPageData({ includeUnitCost: user.role === "ADMIN" }),
    getPharmacySetting(),
  ]);

  return (
    <PosClient
      initialMedicines={medicines}
      initialInvoices={recentInvoices}
      pharmacySetting={pharmacySetting}
      isAdmin={user.role === "ADMIN"}
    />
  );
}
