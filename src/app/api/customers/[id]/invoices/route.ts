import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { getCustomerRecentInvoices } from "@/lib/services/customer-service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const limitParam = searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : 5;

    const data = await getCustomerRecentInvoices(
      id,
      Number.isFinite(limit) ? limit : 5
    );
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error, "GET /api/customers/[id]/invoices");
  }
}
