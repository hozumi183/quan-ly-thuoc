import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError, parseJsonBody } from "@/lib/api-error";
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

    if (auth.session.role !== "ADMIN") {
      const { importPrice: _medImportPrice, batches, ...safeMedicine } =
        medicine;
      void _medImportPrice;
      const safeBatches = batches.map(
        ({ importPrice: _batchImportPrice, ...safeBatch }) => {
          void _batchImportPrice;
          return safeBatch;
        }
      );
      return NextResponse.json({
        medicine: { ...safeMedicine, batches: safeBatches },
      });
    }

    return NextResponse.json({ medicine });
  } catch (error) {
    return handleApiError(error, "GET /api/medicines/[id]");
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
    const body = await parseJsonBody(request);
    const parsed = medicineSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Dữ liệu cập nhật không hợp lệ",
          fieldErrors: z.flattenError(parsed.error).fieldErrors,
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

    if (parsed.data.barcode && parsed.data.barcode !== existing.barcode) {
      const duplicateBarcode = await prisma.medicine.findUnique({
        where: { barcode: parsed.data.barcode },
        select: { id: true, code: true, name: true },
      });
      if (duplicateBarcode && duplicateBarcode.id !== id) {
        return NextResponse.json(
          {
            error: `Mã vạch "${parsed.data.barcode}" đã được gán cho thuốc "${duplicateBarcode.name}" (${duplicateBarcode.code}).`,
          },
          { status: 409 }
        );
      }
    }

    // Chặn đổi đơn vị tính (unit) nếu thuốc đã có lô hàng hoặc giao dịch phát sinh
    if (parsed.data.unit !== existing.unit) {
      const [batchCount, txCount] = await Promise.all([
        prisma.medicineBatch.count({ where: { medicineId: id } }),
        prisma.stockTransaction.count({ where: { medicineId: id } }),
      ]);
      if (batchCount > 0 || txCount > 0) {
        return NextResponse.json(
          {
            error:
              "Không thể thay đổi đơn vị tính của thuốc đã có lô hàng hoặc giao dịch phát sinh để tránh lệch sổ sách hóa đơn cũ.",
          },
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
    return handleApiError(error, "PATCH /api/medicines/[id]");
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

    // Chặn xóa mềm nếu thuốc vẫn còn tồn kho (cả lô còn hạn lẫn lô hết hạn)
    const remainingAgg = await prisma.medicineBatch.aggregate({
      where: { medicineId: id, remainingQty: { gt: 0 } },
      _sum: { remainingQty: true },
    });

    if ((remainingAgg._sum.remainingQty ?? 0) > 0) {
      return NextResponse.json(
        {
          error:
            "Không thể ngừng kinh doanh thuốc đang còn tồn kho. Vui lòng xuất hết hoặc kiểm kê về 0 trước.",
        },
        { status: 409 }
      );
    }

    // Xóa mềm để giữ nguyên toàn vẹn lịch sử nhập/xuất & báo cáo cũ
    await prisma.medicine.update({
      where: { id },
      data: { isActive: false },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/medicines/[id]");
  }
}
