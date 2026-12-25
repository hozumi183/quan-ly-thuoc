import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import {
  createUserSchema,
  updateUserSchema,
  type AdminUserItemDTO,
} from "@/lib/validations/auth";

export async function GET() {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const rawUsers = await prisma.user.findMany({
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        isActive: true,
        createdAt: true,
        _count: {
          select: {
            saleInvoices: true,
            importReceipts: true,
          },
        },
      },
    });

    const users: AdminUserItemDTO[] = rawUsers.map((u) => ({
      id: u.id,
      username: u.username,
      fullName: u.fullName,
      role: u.role,
      isActive: u.isActive,
      createdAt: u.createdAt.toISOString(),
      saleInvoicesCount: u._count.saleInvoices,
      importReceiptsCount: u._count.importReceipts,
    }));

    return NextResponse.json({ users });
  } catch (error) {
    console.error("GET /api/users error:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách tài khoản." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Dữ liệu tạo tài khoản không hợp lệ." },
        { status: 400 }
      );
    }

    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Dữ liệu tài khoản không hợp lệ.",
        },
        { status: 400 }
      );
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const created = await prisma.user.create({
      data: {
        username: parsed.data.username,
        fullName: parsed.data.fullName,
        passwordHash,
        role: parsed.data.role,
        isActive: true,
      },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });

    return NextResponse.json(
      {
        user: {
          ...created,
          createdAt: created.createdAt.toISOString(),
          saleInvoicesCount: 0,
          importReceiptsCount: 0,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Tên đăng nhập này đã tồn tại. Vui lòng chọn tên khác." },
        { status: 409 }
      );
    }

    console.error("POST /api/users error:", error);
    return NextResponse.json(
      { error: "Không thể tạo tài khoản mới." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Dữ liệu cập nhật tài khoản không hợp lệ." },
        { status: 400 }
      );
    }

    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Dữ liệu cập nhật tài khoản không hợp lệ.",
        },
        { status: 400 }
      );
    }

    const { id, fullName, role, isActive, newPassword } = parsed.data;

    // Chặn Admin tự khóa hoặc hạ quyền tài khoản đang đăng nhập
    if (id === auth.session.userId) {
      if (isActive === false) {
        return NextResponse.json(
          { error: "Không thể tự khóa tài khoản Chủ nhà thuốc đang đăng nhập." },
          { status: 400 }
        );
      }
      if (role && role !== "ADMIN") {
        return NextResponse.json(
          { error: "Không thể tự hạ quyền tài khoản đang đăng nhập." },
          { status: 400 }
        );
      }
    }

    const existing = await prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy tài khoản." },
        { status: 404 }
      );
    }

    const updateData: Prisma.UserUpdateInput = {};
    if (fullName !== undefined) updateData.fullName = fullName;
    if (role !== undefined) updateData.role = role;
    if (isActive !== undefined) updateData.isActive = isActive;
    if (newPassword !== undefined) {
      updateData.passwordHash = await bcrypt.hash(newPassword, 10);
    }

    const updated = await prisma.user.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        isActive: true,
        createdAt: true,
        _count: {
          select: {
            saleInvoices: true,
            importReceipts: true,
          },
        },
      },
    });

    return NextResponse.json({
      user: {
        id: updated.id,
        username: updated.username,
        fullName: updated.fullName,
        role: updated.role,
        isActive: updated.isActive,
        createdAt: updated.createdAt.toISOString(),
        saleInvoicesCount: updated._count.saleInvoices,
        importReceiptsCount: updated._count.importReceipts,
      },
    });
  } catch (error) {
    console.error("PATCH /api/users error:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật tài khoản." },
      { status: 500 }
    );
  }
}
