import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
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
    const includeInactive =
      searchParams.get("includeInactive") === "true" &&
      auth.session.role === "ADMIN";

    const result = await getMedicinesWithStock({ q, status, includeInactive });
    return NextResponse.json(result);
  } catch (error) {
    console.error("GET /api/medicines error:", error);
    return NextResponse.json(
      { error: "Không thể tải danh mục thuốc" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = medicineSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Dữ liệu thuốc không hợp lệ",
          fieldErrors: parsed.error.flatten().fieldErrors,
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

    const created = await prisma.medicine.create({
      data: parsed.data,
    });

    return NextResponse.json({ medicine: created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/medicines error:", error);
    return NextResponse.json(
      { error: "Không thể thêm thuốc mới" },
      { status: 500 }
    );
  }
}
