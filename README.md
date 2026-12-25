# PharmaStock — Hệ thống Quản lý Kho Thuốc & Bán Hàng POS

Ứng dụng quản lý kho thuốc nhà thuốc bán lẻ xây dựng trên **Next.js (App Router)**, **Prisma ORM**, và **Neon PostgreSQL**, hỗ trợ chuẩn nghiệp vụ nhà thuốc (FEFO, kiểm soát hạn dùng, tồn đầu kỳ, kiểm kê cân bằng kho, phân quyền ADMIN/STAFF, thanh toán tiền mặt/chuyển khoản, hủy hóa đơn hoàn tồn đúng lô, in hóa đơn K80/A5).

## 1. Biến môi trường

Sao chép `.env.example` thành `.env` và cấu hình đầy đủ 3 biến sau:

```env
# Neon Pooled Connection String (có &pgbouncer=true để chạy ổn định trên serverless)
DATABASE_URL="postgresql://USER:PASSWORD@HOST-pooler.REGION.aws.neon.tech/neondb?sslmode=require&pgbouncer=true"

# Neon Direct Connection String (dùng cho Prisma CLI: prisma db push / generate)
DIRECT_URL="postgresql://USER:PASSWORD@HOST.REGION.aws.neon.tech/neondb?sslmode=require"

# Khóa bí mật ký JWT cookie phiên đăng nhập (>= 32 ký tự ngẫu nhiên)
# Tạo nhanh: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
AUTH_SECRET="replace-with-at-least-32-random-characters"
```

## 2. Cài đặt & Khởi chạy Local

```bash
# 1. Cài đặt dependencies
npm install

# 2. Sinh Prisma Client và đẩy schema lên Neon PostgreSQL
npx prisma generate
npx prisma db push

# 3. Tạo tài khoản Quản trị viên (ADMIN) đầu tiên (an toàn, không ghi đè dữ liệu hiện có)
npm run db:create-admin

# 4. Chạy server phát triển
npm run dev
```

Mở [http://localhost:3000](http://localhost:3000) và đăng nhập bằng tài khoản `admin` / `Admin@123456` (khuyến nghị đổi mật khẩu ngay sau lần đăng nhập đầu tiên).

## 3. Triển khai lên Vercel + Neon PostgreSQL

1. Tạo database trên **Neon** và lấy đủ 2 chuỗi kết nối: **Pooled** (`DATABASE_URL` có `&pgbouncer=true`) và **Direct** (`DIRECT_URL`).
2. Tạo project trên **Vercel**, khai báo 3 Environment Variables: `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`.
3. Đồng bộ schema lên DB production từ máy local (hoặc CI) trước lần deploy đầu tiên / mỗi khi thay đổi `prisma/schema.prisma`:
   ```bash
   npx prisma db push
   npm run db:create-admin
   ```
4. Sau khi deploy, kiểm tra kết nối cơ sở dữ liệu qua endpoint công khai:
   - `GET /api/health` → trả về `200 OK` cùng `{ status: "ok", timestamp }`.
5. Đăng nhập quyền **Chủ nhà thuốc (`ADMIN`)**, vào mục **Cài đặt nhà thuốc** (`/settings`) để cập nhật Tên nhà thuốc, Địa chỉ, SĐT, Mã GPP và lời cảm ơn in trên hóa đơn, sau đó vào **Quản lý tài khoản** (`/users`) để tạo tài khoản **Dược sĩ (`STAFF`)**.

## 4. Lệnh hữu ích

- `npm run dev` — Chạy môi trường phát triển.
- `npm run build` — Build production (tự chạy `prisma generate && next build`).
- `npm run lint` — Kiểm tra ESLint.
- `npm run db:create-admin` — Khởi tạo tài khoản `admin` nếu chưa tồn tại.
- `npm run db:seed` — Nạp dữ liệu mẫu (chỉ cho phép ở môi trường dev, tự động khóa khi `NODE_ENV=production`).
