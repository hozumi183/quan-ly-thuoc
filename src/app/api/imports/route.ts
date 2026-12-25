import { NextRequest, NextResponse } from "next/server";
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

    const receipt = await createImportReceipt(parsed.data);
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
