import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { FefoInsufficientStockError } from "@/lib/fefo";
import { createSaleInvoiceSchema } from "@/lib/validations/sale";
import {
  createSaleInvoice,
  getPosPageData,
} from "@/lib/services/sale-service";

export async function GET() {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const data = await getPosPageData();
    return NextResponse.json(data);
  } catch (error) {
    console.error("GET /api/sales error:", error);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu bán hàng" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = createSaleInvoiceSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Dữ liệu hóa đơn không hợp lệ",
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const invoice = await createSaleInvoice(parsed.data, auth.session.userId);
    return NextResponse.json({ invoice }, { status: 201 });
  } catch (error) {
    if (error instanceof FefoInsufficientStockError) {
      return NextResponse.json(
        {
          error: error.message,
          available: error.available,
          requested: error.requested,
        },
        { status: 409 }
      );
    }

    console.error("POST /api/sales error:", error);
    const message =
      error instanceof Error ? error.message : "Không thể tạo hóa đơn bán lẻ";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
