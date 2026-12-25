import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

// Nạp biến môi trường từ .env (nếu chạy trực tiếp bằng `npx tsx scripts/create-admin.ts`)
function loadEnvIfNeeded() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadEnvIfNeeded();

const prisma = new PrismaClient();

const DEFAULT_ADMIN_USERNAME = "admin";
const DEFAULT_ADMIN_PASSWORD = process.env.ADMIN_INIT_PASSWORD || "Admin@123456";
const DEFAULT_ADMIN_FULLNAME = "Chủ nhà thuốc (Admin)";

async function main() {
  const existing = await prisma.user.findUnique({
    where: { username: DEFAULT_ADMIN_USERNAME },
    select: { id: true, username: true, role: true, isActive: true },
  });

  if (existing) {
    console.log(
      `[create-admin] Tài khoản "${existing.username}" đã tồn tại (role=${existing.role}, isActive=${existing.isActive}). Không thay đổi dữ liệu.`
    );
    return;
  }

  const passwordHash = await bcrypt.hash(DEFAULT_ADMIN_PASSWORD, 10);

  const created = await prisma.user.create({
    data: {
      username: DEFAULT_ADMIN_USERNAME,
      passwordHash,
      fullName: DEFAULT_ADMIN_FULLNAME,
      role: "ADMIN",
      isActive: true,
    },
    select: {
      id: true,
      username: true,
      fullName: true,
      role: true,
    },
  });

  console.log("========================================");
  console.log("[create-admin] Đã khởi tạo tài khoản ADMIN đầu tiên thành công!");
  console.log(`  Username : ${created.username}`);
  console.log(`  Password : ${DEFAULT_ADMIN_PASSWORD}`);
  console.log(`  Vai trò  : ${created.role} (${created.fullName})`);
  console.log("  Lưu ý    : Hãy đổi mật khẩu ngay sau khi đăng nhập lần đầu.");
  console.log("========================================");
}

main()
  .catch((err) => {
    console.error("[create-admin] Lỗi khởi tạo tài khoản admin:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
