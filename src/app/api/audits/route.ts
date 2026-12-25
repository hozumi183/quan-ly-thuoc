import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { createAuditSchema } from "@/lib/validations/audit";
import {
  createInventoryAudit,
  getAuditPageData,
} from "@/lib/services/audit-service";

export async function GET() {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const data = await getAuditPageData();
    return NextResponse.json(data);
  } catch (error) {
    console.error("GET /api/audits error:", error);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu kiểm kê kho" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = createAuditSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Dữ liệu kiểm kê không hợp lệ",
          fieldErrors: parsed.error.flatten().fieldErrors,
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
    console.error("POST /api/audits error:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Không thể chốt phiếu kiểm kê kho";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
