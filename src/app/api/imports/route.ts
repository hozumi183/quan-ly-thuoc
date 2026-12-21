import { NextRequest, NextResponse } from "next/server";
import { createImportReceiptSchema } from "@/lib/validations/import";
import {
  createImportReceipt,
  getImportPageData,
} from "@/lib/services/import-service";

export async function GET() {
  try {
    const data = await getImportPageData();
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
