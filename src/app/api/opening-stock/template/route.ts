import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { buildImportExcelTemplateBuffer } from "@/lib/excel-parse";

export async function GET() {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  const buffer = buildImportExcelTemplateBuffer("MauTonDauKy");

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="mau-ton-dau-ky.xlsx"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
