import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getFilteredTransactions } from "@/lib/services/transaction-service";

export async function GET(request: NextRequest) {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const rawPage = Number.parseInt(searchParams.get("page") ?? "", 10);
    const rawPageSize = Number.parseInt(searchParams.get("pageSize") ?? "", 10);

    const result = await getFilteredTransactions({
      q: searchParams.get("q") ?? undefined,
      type: searchParams.get("type") ?? undefined,
      from: searchParams.get("from") ?? undefined,
      to: searchParams.get("to") ?? undefined,
      page: Number.isFinite(rawPage) && rawPage > 0 ? rawPage : undefined,
      pageSize:
        Number.isFinite(rawPageSize) && rawPageSize > 0
          ? rawPageSize
          : undefined,
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error("GET /api/transactions error:", error);
    return NextResponse.json(
      { error: "Không thể tải lịch sử giao dịch" },
      { status: 500 }
    );
  }
}
