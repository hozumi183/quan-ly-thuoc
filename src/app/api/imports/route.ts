import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  createImportReceiptSchema,
  RECEIPT_TYPES,
  type ImportReceiptType,
} from "@/lib/validations/import";
import {
  createImportReceipt,
  getImportPageData,
} from "@/lib/services/import-service";

export async function GET(request: NextRequest) {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const rawTypes = searchParams.get("types");
    const validTypes = rawTypes
      ? rawTypes
          .split(",")
          .map((t) => t.trim())
          .filter((t): t is ImportReceiptType =>
            (RECEIPT_TYPES as readonly string[]).includes(t)
          )
      : undefined;

    if (
      validTypes?.includes("OPENING_STOCK") &&
      auth.session.role !== "ADMIN"
    ) {
      return NextResponse.json(
        { error: "Bạn không có quyền truy cập dữ liệu tồn đầu kỳ." },
        { status: 403 }
      );
    }

    const data = await getImportPageData(
      validTypes && validTypes.length > 0 ? { types: validTypes } : undefined
    );
    return NextResponse.json(data);
  } catch (error) {
    console.error("GET /api/imports error:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách phiếu nhập kho" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = createImportReceiptSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Dữ liệu phiếu nhập không hợp lệ",
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    if (
      parsed.data.type === "OPENING_STOCK" &&
      auth.session.role !== "ADMIN"
    ) {
      return NextResponse.json(
        { error: "Chỉ Chủ nhà thuốc (ADMIN) mới có quyền nhập tồn đầu kỳ." },
        { status: 403 }
      );
    }

    const receipt = await createImportReceipt(
      parsed.data,
      auth.session.userId
    );
    return NextResponse.json({ receipt }, { status: 201 });
  } catch (error) {
    console.error("POST /api/imports error:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Không thể lưu phiếu nhập kho";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
