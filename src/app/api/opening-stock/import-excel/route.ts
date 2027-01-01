import { NextRequest } from "next/server";
import { processExcelImportRequest } from "@/lib/services/excel-import-service";

export async function POST(request: NextRequest) {
  return processExcelImportRequest(request, "OPENING_STOCK");
}
