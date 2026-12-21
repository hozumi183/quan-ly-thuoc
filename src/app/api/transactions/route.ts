import { NextRequest, NextResponse } from "next/server";
import { getFilteredTransactions } from "@/lib/services/transaction-service";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const result = await getFilteredTransactions({
      q: searchParams.get("q") ?? undefined,
      type: searchParams.get("type") ?? undefined,
      from: searchParams.get("from") ?? undefined,
      to: searchParams.get("to") ?? undefined,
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
