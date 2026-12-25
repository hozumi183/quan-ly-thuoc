import { requirePageUser } from "@/lib/auth";
import { getMedicinesWithStock } from "@/lib/services/medicine-service";
import { MedicinesClient } from "@/components/medicines/medicines-client";

export const dynamic = "force-dynamic";

export default async function MedicinesPage() {
  const user = await requirePageUser();
  const { medicines, nextSuggestedCode } = await getMedicinesWithStock();

  return (
    <MedicinesClient
      initialMedicines={medicines}
      initialSuggestedCode={nextSuggestedCode}
      isAdmin={user.role === "ADMIN"}
    />
  );
}
