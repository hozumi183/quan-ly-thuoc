import { getImportPageData } from "@/lib/services/import-service";
import { ImportsClient } from "@/components/imports/imports-client";

export const dynamic = "force-dynamic";

export default async function ImportsPage() {
  const { receipts, suppliers, medicines } = await getImportPageData();

  return (
    <ImportsClient
      initialReceipts={receipts}
      initialSuppliers={suppliers}
      medicines={medicines}
    />
  );
}
