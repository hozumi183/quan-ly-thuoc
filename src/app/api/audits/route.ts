import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError, parseJsonBody } from "@/lib/api-error";
import { createAuditSchema } from "@/lib/validations/audit";
import {
  createInventoryAudit,
  getAuditPageData,
} from "@/lib/services/audit-service";

export async function GET(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? undefined;
    const includeZeroStock = searchParams.get("includeZeroStock") === "true";

    const data = await getAuditPageData({ q, includeZeroStock });
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error, "GET /api/audits");
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await parseJsonBody(request);
    const parsed = createAuditSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Dữ liệu kiểm kê không hợp lệ",
          fieldErrors: z.flattenError(parsed.error).fieldErrors,
        },
        { status: 400 }
      );
    }

    const audit = await createInventoryAudit(
      parsed.data,
      auth.session.userId
    );
    return NextResponse.json({ audit }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/audits");
  }
}
