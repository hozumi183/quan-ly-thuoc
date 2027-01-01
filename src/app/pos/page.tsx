import type { Metadata } from "next";
import { requirePageUser } from "@/lib/auth";
import { getPosPageData } from "@/lib/services/sale-service";
import { getPharmacySetting } from "@/lib/services/settings-service";
import { getDoseCombos } from "@/lib/services/combo-service";
import { PosClient } from "@/components/pos/pos-client";

export const metadata: Metadata = {
  title: "Bán hàng (POS)",
};

export const dynamic = "force-dynamic";

export default async function PosPage() {
  const user = await requirePageUser();
  const isAdmin = user.role === "ADMIN";
  const [{ medicines, recentInvoices }, pharmacySetting, combos] =
    await Promise.all([
      getPosPageData({
        includeUnitCost: isAdmin,
        createdById: isAdmin ? undefined : user.id,
      }),
      getPharmacySetting(),
      getDoseCombos({ includeInactive: false }),
    ]);

  return (
    <PosClient
      initialMedicines={medicines}
      initialInvoices={recentInvoices}
      initialCombos={combos}
      pharmacySetting={pharmacySetting}
      isAdmin={isAdmin}
    />
  );
}
