import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError, parseJsonBody } from "@/lib/api-error";
import { pharmacySettingSchema } from "@/lib/validations/settings";
import {
  getPharmacySetting,
  upsertPharmacySetting,
} from "@/lib/services/settings-service";

export async function GET() {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const setting = await getPharmacySetting();
    return NextResponse.json({ setting });
  } catch (error) {
    return handleApiError(error, "GET /api/settings");
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await parseJsonBody(request);
    const parsed = pharmacySettingSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Thông tin nhà thuốc không hợp lệ.",
          fieldErrors: z.flattenError(parsed.error).fieldErrors,
        },
        { status: 400 }
      );
    }

    const setting = await upsertPharmacySetting(parsed.data);
    return NextResponse.json({ setting });
  } catch (error) {
    return handleApiError(error, "PUT /api/settings");
  }
}
