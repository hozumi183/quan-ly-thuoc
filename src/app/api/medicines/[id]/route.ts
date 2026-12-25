import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { medicineSchema } from "@/lib/validations/medicine";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const medicine = await prisma.medicine.findFirst({
      where: { id, isActive: true },
      include: {
        batches: {
          orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
        },
      },
    });

    if (!medicine) {
      return NextResponse.json(
        { error: "Không tìm thấy thuốc" },
        { status: 404 }
      );
    }

    return NextResponse.json({ medicine });
  } catch (error) {
    console.error("GET /api/medicines/[id] error:", error);
    return NextResponse.json(
      { error: "Không thể tải thông tin thuốc" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = medicineSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Dữ liệu cập nhật không hợp lệ",
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const existing = await prisma.medicine.findFirst({
      where: { id, isActive: true },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy thuốc cần chỉnh sửa" },
        { status: 404 }
      );
    }

    if (parsed.data.code !== existing.code) {
      const duplicate = await prisma.medicine.findUnique({
        where: { code: parsed.data.code },
      });
      if (duplicate) {
        return NextResponse.json(
          { error: `Mã thuốc "${parsed.data.code}" đã được sử dụng.` },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.medicine.update({
      where: { id },
      data: parsed.data,
    });

    return NextResponse.json({ medicine: updated });
  } catch (error) {
    console.error("PATCH /api/medicines/[id] error:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật thông tin thuốc" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const existing = await prisma.medicine.findFirst({
      where: { id, isActive: true },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy thuốc cần xóa" },
        { status: 404 }
      );
    }

    // Xóa mềm để giữ nguyên toàn vẹn lịch sử nhập/xuất & báo cáo cũ
    await prisma.medicine.update({
      where: { id },
      data: { isActive: false },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/medicines/[id] error:", error);
    return NextResponse.json(
      { error: "Không thể xóa thuốc" },
      { status: 500 }
    );
  }
}
