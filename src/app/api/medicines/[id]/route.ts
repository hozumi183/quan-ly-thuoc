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
        units: {
          orderBy: [{ conversionRate: "asc" }, { name: "asc" }],
        },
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

    const { units, ...medicineData } = parsed.data;

    const existing = await prisma.medicine.findFirst({
      where: { id, isActive: true },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy thuốc cần chỉnh sửa" },
        { status: 404 }
      );
    }

    if (medicineData.code !== existing.code) {
      const duplicate = await prisma.medicine.findUnique({
        where: { code: medicineData.code },
      });
      if (duplicate) {
        return NextResponse.json(
          { error: `Mã thuốc "${medicineData.code}" đã được sử dụng.` },
          { status: 409 }
        );
      }
    }

    // Kiểm tra trùng mã vạch trên các thuốc khác và đơn vị quy đổi của các thuốc khác
    const allBarcodes = [
      ...(medicineData.barcode ? [medicineData.barcode] : []),
      ...units.map((u) => u.barcode).filter((b): b is string => Boolean(b)),
    ];

    if (allBarcodes.length > 0) {
      const [conflictMed, conflictUnit] = await Promise.all([
        prisma.medicine.findFirst({
          where: {
            id: { not: id },
            barcode: { in: allBarcodes },
          },
          select: { code: true, name: true, barcode: true },
        }),
        prisma.medicineUnit.findFirst({
          where: {
            medicineId: { not: id },
            barcode: { in: allBarcodes },
          },
          select: {
            barcode: true,
            name: true,
            medicine: { select: { code: true, name: true } },
          },
        }),
      ]);

      if (conflictMed) {
        return NextResponse.json(
          {
            error: `Mã vạch "${conflictMed.barcode}" đã được gán cho thuốc "${conflictMed.name}" (${conflictMed.code}).`,
          },
          { status: 409 }
        );
      }

      if (conflictUnit) {
        return NextResponse.json(
          {
            error: `Mã vạch "${conflictUnit.barcode}" đã được gán cho đơn vị "${conflictUnit.name}" của thuốc "${conflictUnit.medicine.name}" (${conflictUnit.medicine.code}).`,
          },
          { status: 409 }
        );
      }
    }

    // Chặn đổi đơn vị cơ bản (unit) nếu thuốc đã có lô hàng hoặc giao dịch phát sinh
    if (medicineData.unit !== existing.unit) {
      const [batchCount, txCount] = await Promise.all([
        prisma.medicineBatch.count({ where: { medicineId: id } }),
        prisma.stockTransaction.count({ where: { medicineId: id } }),
      ]);
      if (batchCount > 0 || txCount > 0) {
        return NextResponse.json(
          {
            error:
              "Không thể thay đổi đơn vị cơ bản của thuốc đã có lô hàng hoặc giao dịch phát sinh để tránh lệch sổ sách hóa đơn cũ.",
          },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      // Xóa đơn vị quy đổi cũ trước để tránh xung đột unique (medicineId, name) hoặc barcode khi sửa
      await tx.medicineUnit.deleteMany({ where: { medicineId: id } });

      return tx.medicine.update({
        where: { id },
        data: {
          ...medicineData,
          ...(units.length > 0
            ? {
                units: {
                  create: units.map((u) => ({
                    name: u.name,
                    conversionRate: u.conversionRate,
                    sellPrice: u.sellPrice,
                    barcode: u.barcode ?? null,
                  })),
                },
              }
            : {}),
        },
        include: {
          units: {
            orderBy: [{ conversionRate: "asc" }, { name: "asc" }],
          },
        },
      });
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
