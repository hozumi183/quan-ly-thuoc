import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const existing = await prisma.medicine.findUnique({
      where: { id },
      select: { id: true, code: true, name: true, isActive: true },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy thuốc cần khôi phục." },
        { status: 404 }
      );
    }

    if (existing.isActive) {
      return NextResponse.json({ medicine: existing });
    }

    const restored = await prisma.medicine.update({
      where: { id },
      data: { isActive: true },
    });

    return NextResponse.json({ medicine: restored });
  } catch (error) {
    console.error("POST /api/medicines/[id]/restore error:", error);
    return NextResponse.json(
      { error: "Không thể khôi phục thuốc." },
      { status: 500 }
    );
  }
}
