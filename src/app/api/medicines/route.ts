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

    const existing = await prisma.medicine.findUnique({
      where: { code: parsed.data.code },
    });

    if (existing) {
      return NextResponse.json(
        {
          error: existing.isActive
            ? `Mã thuốc "${parsed.data.code}" đã tồn tại trong danh mục.`
            : `Mã thuốc "${parsed.data.code}" đã từng được sử dụng trước đây. Vui lòng chọn mã thuốc khác.`,
        },
        { status: 409 }
      );
    }

    if (parsed.data.barcode) {
      const existingBarcode = await prisma.medicine.findUnique({
        where: { barcode: parsed.data.barcode },
        select: { id: true, code: true, name: true },
      });
      if (existingBarcode) {
        return NextResponse.json(
          {
            error: `Mã vạch "${parsed.data.barcode}" đã được gán cho thuốc "${existingBarcode.name}" (${existingBarcode.code}).`,
          },
          { status: 409 }
        );
      }
    }

    const created = await prisma.medicine.create({
      data: parsed.data,
    });

    return NextResponse.json({ medicine: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/medicines");
  }
}
