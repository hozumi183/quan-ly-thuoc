import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { FefoInsufficientStockError } from "@/lib/fefo";

/**
 * Lỗi nghiệp vụ hợp lệ được phép trả thẳng message tiếng Việt về phía client.
 * Mọi lỗi hệ thống/DB không phải AppError đều được ẩn sau thông báo chung (500).
 */
export class AppError extends Error {
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.details = details;
  }
}

/** Parse JSON body an toàn, ném AppError 400 nếu payload JSON hỏng */
export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError("Dữ liệu JSON gửi lên không hợp lệ.", 400);
  }
}

/**
 * Chuẩn hóa phản hồi lỗi cho toàn bộ API routes:
 * - AppError -> statusCode & message nghiệp vụ
 * - FefoInsufficientStockError -> 409 Conflict kèm tồn khả dụng
 * - SyntaxError -> 400 Bad Request
 * - Prisma P2002 -> 409 Conflict, P2025 -> 404 Not Found, P2003 -> 400 Bad Request
 * - Lỗi khác -> log server-side và trả message chung 500 (không lộ nội bộ DB/Neon)
 */
export function handleApiError(
  error: unknown,
  contextLabel: string
): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json(
      {
        error: error.message,
        ...(error.details !== undefined ? { details: error.details } : {}),
      },
      { status: error.statusCode }
    );
  }

  if (error instanceof FefoInsufficientStockError) {
    return NextResponse.json(
      {
        error: error.message,
        available: error.available,
        requested: error.requested,
      },
      { status: 409 }
    );
  }

  if (error instanceof SyntaxError) {
    return NextResponse.json(
      { error: "Dữ liệu JSON gửi lên không hợp lệ." },
      { status: 400 }
    );
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return NextResponse.json(
        {
          error:
            "Dữ liệu bị trùng lặp (mã hoặc khóa duy nhất đã tồn tại). Vui lòng thử lại.",
        },
        { status: 409 }
      );
    }
    if (error.code === "P2025") {
      return NextResponse.json(
        { error: "Không tìm thấy bản ghi cần thao tác." },
        { status: 404 }
      );
    }
    if (error.code === "P2003") {
      return NextResponse.json(
        { error: "Dữ liệu tham chiếu không hợp lệ hoặc không tồn tại." },
        { status: 400 }
      );
    }
  }

  console.error(`${contextLabel} error:`, error);
  return NextResponse.json(
    { error: "Đã có lỗi hệ thống, vui lòng thử lại sau." },
    { status: 500 }
  );
}
