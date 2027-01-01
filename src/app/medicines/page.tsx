import type { Metadata } from "next";
import { requirePageUser } from "@/lib/auth";
import { getMedicinesWithStock } from "@/lib/services/medicine-service";
import { MedicinesClient } from "@/components/medicines/medicines-client";

export const metadata: Metadata = {
  title: "Danh mục thuốc",
};

export const dynamic = "force-dynamic";

export default async function MedicinesPage() {
  const user = await requirePageUser();
  const isAdmin = user.role === "ADMIN";
  const { medicines, nextSuggestedCode } = await getMedicinesWithStock({
    includeInactive: isAdmin,
    includeImportPrice: isAdmin,
  });

  return (
    <MedicinesClient
      initialMedicines={medicines}
      initialSuggestedCode={nextSuggestedCode}
      isAdmin={isAdmin}
    />
  );
}
