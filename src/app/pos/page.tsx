import { requirePageUser } from "@/lib/auth";
import { getPosPageData } from "@/lib/services/sale-service";
import { getPharmacySetting } from "@/lib/services/settings-service";
import { getDoseCombos } from "@/lib/services/combo-service";
import { PosClient } from "@/components/pos/pos-client";

export const dynamic = "force-dynamic";

export default async function PosPage() {
  const user = await requirePageUser();
  const [{ medicines, recentInvoices }, pharmacySetting, combos] =
    await Promise.all([
      getPosPageData({ includeUnitCost: user.role === "ADMIN" }),
      getPharmacySetting(),
      getDoseCombos({ includeInactive: false }),
    ]);

  return (
    <PosClient
      initialMedicines={medicines}
      initialInvoices={recentInvoices}
      initialCombos={combos}
      pharmacySetting={pharmacySetting}
      isAdmin={user.role === "ADMIN"}
    />
  );
}
