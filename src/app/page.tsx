import { requirePageUser } from "@/lib/auth";
import { getDashboardData } from "@/lib/services/dashboard-service";
import { DashboardClient } from "@/components/dashboard/dashboard-client";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requirePageUser();
  const data = await getDashboardData({
    userId: user.id,
    role: user.role,
  });
  return <DashboardClient data={data} userFullName={user.fullName} />;
}
