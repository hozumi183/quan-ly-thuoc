import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

// Lưu singleton trên globalThis cho cả dev lẫn production serverless (tránh mở thừa kết nối Neon)
globalForPrisma.prisma = prisma;
