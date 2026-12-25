import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError, parseJsonBody } from "@/lib/api-error";
import { voidSaleInvoiceSchema } from "@/lib/validations/sale";
import { voidSaleInvoice } from "@/lib/services/sale-service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const body = await parseJsonBody(request);
    const parsed = voidSaleInvoiceSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Lý do hủy hóa đơn không hợp lệ.",
          fieldErrors: z.flattenError(parsed.error).fieldErrors,
        },
        { status: 400 }
      );
    }

    const invoice = await voidSaleInvoice(
      id,
      parsed.data.voidReason,
      auth.session.userId
    );
    return NextResponse.json({ invoice });
  } catch (error) {
    return handleApiError(error, "POST /api/sales/[id]/void");
  }
}
