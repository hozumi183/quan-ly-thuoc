import { z } from "zod";

export const USER_ROLES = ["ADMIN", "STAFF"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Chủ nhà thuốc",
  STAFF: "Dược sĩ",
};

export const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên đăng nhập")
    .max(50, "Tên đăng nhập quá dài")
    .transform((v) => v.toLowerCase()),
  password: z
    .string()
    .min(1, "Vui lòng nhập mật khẩu")
    .max(100, "Mật khẩu quá dài"),
});

export const changePasswordSchema = z.object({
  currentPassword: z
    .string()
    .min(1, "Vui lòng nhập mật khẩu hiện tại")
    .max(100, "Mật khẩu quá dài"),
  newPassword: z
    .string()
    .min(6, "Mật khẩu mới phải có ít nhất 6 ký tự")
    .max(100, "Mật khẩu mới quá dài"),
});

export const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Tên đăng nhập phải có ít nhất 3 ký tự")
    .max(30, "Tên đăng nhập tối đa 30 ký tự")
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      "Tên đăng nhập chỉ được chứa chữ cái không dấu, số và ký tự . _ -"
    )
    .transform((v) => v.toLowerCase()),
  fullName: z
    .string()
    .trim()
    .min(2, "Họ tên phải có ít nhất 2 ký tự")
    .max(100, "Họ tên quá dài"),
  password: z
    .string()
    .min(6, "Mật khẩu phải có ít nhất 6 ký tự")
    .max(100, "Mật khẩu quá dài"),
  role: z.enum(USER_ROLES).default("STAFF"),
});

export const updateUserSchema = z.object({
  id: z.string().min(1, "Thiếu ID tài khoản").max(50),
  fullName: z
    .string()
    .trim()
    .min(2, "Họ tên phải có ít nhất 2 ký tự")
    .max(100, "Họ tên quá dài")
    .optional(),
  role: z.enum(USER_ROLES).optional(),
  isActive: z.boolean().optional(),
  newPassword: z
    .string()
    .min(6, "Mật khẩu mới phải có ít nhất 6 ký tự")
    .max(100, "Mật khẩu mới quá dài")
    .optional(),
});

export interface AuthUserDTO {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  createdAt?: string;
}

export interface AdminUserItemDTO extends AuthUserDTO {
  createdAt: string;
  saleInvoicesCount: number;
  importReceiptsCount: number;
}
