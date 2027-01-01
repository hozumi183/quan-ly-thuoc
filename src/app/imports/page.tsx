import type { Metadata } from "next";
import { requirePageUser } from "@/lib/auth";
import { getImportPageData } from "@/lib/services/import-service";
import { ImportsClient } from "@/components/imports/imports-client";

export const metadata: Metadata = {
  title: "Nhập kho",
};

export const dynamic = "force-dynamic";

export default async function ImportsPage() {
  await requirePageUser(["ADMIN"]);
  const { receipts, suppliers, medicines } = await getImportPageData();

  return (
    <ImportsClient
      initialReceipts={receipts}
      initialSuppliers={suppliers}
      medicines={medicines}
    />
  );
}
