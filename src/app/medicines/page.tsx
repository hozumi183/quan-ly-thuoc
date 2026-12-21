import { getMedicinesWithStock } from "@/lib/services/medicine-service";
import { MedicinesClient } from "@/components/medicines/medicines-client";

export const dynamic = "force-dynamic";

export default async function MedicinesPage() {
  const { medicines, nextSuggestedCode } = await getMedicinesWithStock();

  return (
    <MedicinesClient
      initialMedicines={medicines}
      initialSuggestedCode={nextSuggestedCode}
    />
  );
}
