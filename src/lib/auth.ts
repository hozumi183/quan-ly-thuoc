import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  AUTH_COOKIE_NAME,
  verifySessionToken,
  type SessionPayload,
} from "@/lib/auth-session";
import type { AuthUserDTO, UserRole } from "@/lib/validations/auth";

export async function getSessionFromCookies(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

/**
 * Xác thực phiên hiện tại và đối chiếu trạng thái `isActive` + `role` mới nhất từ DB.
 * Đảm bảo khi Admin khóa tài khoản hoặc đổi vai trò, quyền có hiệu lực ngay lập tức.
 */
export async function getCurrentUser(): Promise<AuthUserDTO | null> {
  const session = await getSessionFromCookies();
  if (!session) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      username: true,
      fullName: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
  });

  if (!user || !user.isActive) {
    return null;
  }

  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
  };
}

/**
 * Helper kiểm tra đăng nhập và phân quyền (RBAC) cho tất cả API routes.
 */
export async function requireAuth(allowedRoles?: UserRole[]): Promise<
  | {
      session: SessionPayload;
      user: AuthUserDTO;
      errorResponse: null;
    }
  | {
      session: null;
      user: null;
      errorResponse: NextResponse;
    }
> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      session: null,
      user: null,
      errorResponse: NextResponse.json(
        { error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại." },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return {
      session: null,
      user: null,
      errorResponse: NextResponse.json(
        { error: "Bạn không có quyền thực hiện thao tác này." },
        { status: 403 }
      ),
    };
  }

  return {
    session: {
      userId: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
    },
    user,
    errorResponse: null,
  };
}

/**
 * Helper bảo vệ Server Component pages theo phiên đăng nhập và vai trò.
 */
export async function requirePageUser(
  allowedRoles?: UserRole[]
): Promise<AuthUserDTO> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    redirect("/pos");
  }
  return user;
}
