import type { Metadata } from "next";
import { requirePageUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getDoseCombos } from "@/lib/services/combo-service";
import { CombosClient } from "@/components/combos/combos-client";
import type { ComboMedicineOption } from "@/components/combos/combo-form-dialog";

export const metadata: Metadata = {
  title: "Đơn liều mẫu",
};

export const dynamic = "force-dynamic";

export default async function CombosPage() {
  const user = await requirePageUser();
  const isAdmin = user.role === "ADMIN";

  const [combos, rawMedicines] = await Promise.all([
    getDoseCombos({ includeInactive: isAdmin }),
    prisma.medicine.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        code: true,
        barcode: true,
        name: true,
        activeIngredient: true,
        unit: true,
        importPrice: true,
        sellPrice: true,
        units: {
          orderBy: [{ conversionRate: "asc" }, { name: "asc" }],
          select: {
            id: true,
            name: true,
            conversionRate: true,
            sellPrice: true,
            barcode: true,
          },
        },
      },
    }),
  ]);

  const medicines: ComboMedicineOption[] = rawMedicines.map((m) => ({
    id: m.id,
    code: m.code,
    barcode: m.barcode,
    name: m.name,
    activeIngredient: m.activeIngredient,
    unit: m.unit,
    importPrice: isAdmin ? m.importPrice : 0,
    sellPrice: m.sellPrice,
    units: m.units.map((u) => ({
      id: u.id,
      name: u.name,
      conversionRate: u.conversionRate,
      sellPrice: u.sellPrice,
      barcode: u.barcode ?? null,
    })),
  }));

  return (
    <CombosClient
      initialCombos={combos}
      medicines={medicines}
      isAdmin={isAdmin}
    />
  );
}
