import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError, parseJsonBody } from "@/lib/api-error";
import { prisma } from "@/lib/prisma";
import { medicineSchema } from "@/lib/validations/medicine";
import { getMedicinesWithStock } from "@/lib/services/medicine-service";

export async function GET(request: NextRequest) {
  const auth = await requireAuth(["ADMIN", "STAFF"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? undefined;
    const status = searchParams.get("status") ?? undefined;
    const isAdmin = auth.session.role === "ADMIN";
    const includeInactive =
      searchParams.get("includeInactive") === "true" && isAdmin;

    const result = await getMedicinesWithStock({
      q,
      status,
      includeInactive,
      includeImportPrice: isAdmin,
    });
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "GET /api/medicines");
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await parseJsonBody(request);
    const parsed = medicineSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Dữ liệu thuốc không hợp lệ",
          fieldErrors: z.flattenError(parsed.error).fieldErrors,
        },
        { status: 400 }
      );
    }

    const { units, ...medicineData } = parsed.data;

    const existing = await prisma.medicine.findUnique({
      where: { code: medicineData.code },
    });

    if (existing) {
      return NextResponse.json(
        {
          error: existing.isActive
            ? `Mã thuốc "${medicineData.code}" đã tồn tại trong danh mục.`
            : `Mã thuốc "${medicineData.code}" đã từng được sử dụng trước đây. Vui lòng chọn mã thuốc khác.`,
        },
        { status: 409 }
      );
    }

    // Kiểm tra trùng mã vạch trên cả Medicine và MedicineUnit
    const allBarcodes = [
      ...(medicineData.barcode ? [medicineData.barcode] : []),
      ...units.map((u) => u.barcode).filter((b): b is string => Boolean(b)),
    ];

    if (allBarcodes.length > 0) {
      const [conflictMed, conflictUnit] = await Promise.all([
        prisma.medicine.findFirst({
          where: { barcode: { in: allBarcodes } },
          select: { code: true, name: true, barcode: true },
        }),
        prisma.medicineUnit.findFirst({
          where: { barcode: { in: allBarcodes } },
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

    const created = await prisma.medicine.create({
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

    return NextResponse.json({ medicine: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/medicines");
  }
}
