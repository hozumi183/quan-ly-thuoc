import { SignJWT, jwtVerify } from "jose";
import type { UserRole } from "@/lib/validations/auth";

export const AUTH_COOKIE_NAME = "pharmastock_session";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // 7 ngày

export interface SessionPayload {
  userId: string;
  username: string;
  fullName: string;
  role: UserRole;
}

const DEV_FALLBACK_SECRET =
  "pharmastock-local-dev-secret-change-in-production-env";

let warnedMissingSecret = false;

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET?.trim();
  if (secret && secret.length >= 16) {
    return new TextEncoder().encode(secret);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Thiếu biến môi trường AUTH_SECRET (tối thiểu 16 ký tự) trong môi trường production."
    );
  }

  if (!warnedMissingSecret) {
    warnedMissingSecret = true;
    console.warn(
      "[Auth] Chưa cấu hình AUTH_SECRET trong .env — đang dùng khóa tạm cho môi trường local dev."
    );
  }

  return new TextEncoder().encode(DEV_FALLBACK_SECRET);
}

export async function signSessionToken(
  payload: SessionPayload
): Promise<string> {
  return new SignJWT({
    userId: payload.userId,
    username: payload.username,
    fullName: payload.fullName,
    role: payload.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ["HS256"],
    });
    const userId = typeof payload.userId === "string" ? payload.userId : "";
    const username =
      typeof payload.username === "string" ? payload.username : "";
    const fullName =
      typeof payload.fullName === "string" ? payload.fullName : "";
    const role =
      payload.role === "ADMIN" || payload.role === "STAFF"
        ? payload.role
        : null;

    if (!userId || !username || !fullName || !role) {
      return null;
    }

    return { userId, username, fullName, role };
  } catch {
    return null;
  }
}

export function getSessionCookieOptions(maxAge = SESSION_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}
