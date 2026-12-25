import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import {
  getOpeningStockReport,
  type OpeningStockExpiryFilter,
} from "@/lib/services/opening-stock-service";

export async function GET(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? undefined;
    const rawExpiry = searchParams.get("expiry");
    const expiry: OpeningStockExpiryFilter =
      rawExpiry === "expiring" || rawExpiry === "expired" ? rawExpiry : "all";

    const report = await getOpeningStockReport({ q, expiry });
    return NextResponse.json(report);
  } catch (error) {
    return handleApiError(error, "GET /api/opening-stock/report");
  }
}
