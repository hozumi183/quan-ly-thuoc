import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError, parseJsonBody } from "@/lib/api-error";
import { doseComboSchema } from "@/lib/validations/combo";
import {
  deleteDoseCombo,
  updateDoseCombo,
} from "@/lib/services/combo-service";

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const body = await parseJsonBody(request);
    const parsed = doseComboSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Dữ liệu cập nhật đơn liều mẫu không hợp lệ",
          fieldErrors: z.flattenError(parsed.error).fieldErrors,
        },
        { status: 400 }
      );
    }

    const combo = await updateDoseCombo(id, parsed.data);
    return NextResponse.json({ combo });
  } catch (error) {
    return handleApiError(error, "PUT /api/combos/[id]");
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return PUT(request, context);
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    await deleteDoseCombo(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/combos/[id]");
  }
}
