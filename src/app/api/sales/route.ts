import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError, parseJsonBody } from "@/lib/api-error";
import { createSaleInvoiceSchema } from "@/lib/validations/sale";
import {
  createSaleInvoice,
  getPosPageData,
} from "@/lib/services/sale-service";

export async function GET() {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const isAdmin = auth.session.role === "ADMIN";
    const data = await getPosPageData({
      includeUnitCost: isAdmin,
      createdById: isAdmin ? undefined : auth.session.userId,
    });
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error, "GET /api/sales");
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await parseJsonBody(request);
    const parsed = createSaleInvoiceSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Dữ liệu hóa đơn không hợp lệ",
          fieldErrors: z.flattenError(parsed.error).fieldErrors,
        },
        { status: 400 }
      );
    }

    const invoice = await createSaleInvoice(parsed.data, auth.session.userId, {
      includeUnitCost: auth.session.role === "ADMIN",
    });
    return NextResponse.json({ invoice }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/sales");
  }
}
