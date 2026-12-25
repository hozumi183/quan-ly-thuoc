import { requirePageUser } from "@/lib/auth";
import { getDashboardData } from "@/lib/services/dashboard-service";
import { DashboardClient } from "@/components/dashboard/dashboard-client";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  await requirePageUser();
  const data = await getDashboardData();
  return <DashboardClient data={data} />;
}
