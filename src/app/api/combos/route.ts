import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError, parseJsonBody } from "@/lib/api-error";
import {
  doseComboSchema,
  updateDoseComboWithIdSchema,
} from "@/lib/validations/combo";
import {
  createDoseCombo,
  deleteDoseCombo,
  getDoseCombos,
  updateDoseCombo,
} from "@/lib/services/combo-service";

export async function GET(request: NextRequest) {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const includeInactive =
      searchParams.get("includeInactive") === "true" &&
      auth.session.role === "ADMIN";
    const combos = await getDoseCombos({ includeInactive });
    return NextResponse.json({ combos });
  } catch (error) {
    return handleApiError(error, "GET /api/combos");
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await parseJsonBody(request);
    const parsed = doseComboSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Dữ liệu đơn liều mẫu không hợp lệ",
          fieldErrors: z.flattenError(parsed.error).fieldErrors,
        },
        { status: 400 }
      );
    }

    const combo = await createDoseCombo(parsed.data);
    return NextResponse.json({ combo }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/combos");
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await parseJsonBody(request);
    const parsed = updateDoseComboWithIdSchema.safeParse(body);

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

    const { id, ...input } = parsed.data;
    const combo = await updateDoseCombo(id, input);
    return NextResponse.json({ combo });
  } catch (error) {
    return handleApiError(error, "PUT /api/combos");
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    let id = searchParams.get("id")?.trim() ?? "";

    if (!id) {
      try {
        const body = (await parseJsonBody(request)) as { id?: unknown };
        if (typeof body?.id === "string") {
          id = body.id.trim();
        }
      } catch {
        // Không có JSON body
      }
    }

    if (!id) {
      return NextResponse.json(
        { error: "Thiếu mã đơn liều mẫu cần xóa." },
        { status: 400 }
      );
    }

    await deleteDoseCombo(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/combos");
  }
}
