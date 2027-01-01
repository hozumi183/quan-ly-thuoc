import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requirePageUser } from "@/lib/auth";
import type { AdminUserItemDTO } from "@/lib/validations/auth";
import { UsersClient } from "@/components/users/users-client";

export const metadata: Metadata = {
  title: "Quản lý tài khoản",
};

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const currentUser = await requirePageUser(["ADMIN"]);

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

  return <UsersClient initialUsers={users} currentUserId={currentUser.id} />;
}
