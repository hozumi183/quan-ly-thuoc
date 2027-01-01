import type { Metadata } from "next";
import { requirePageUser } from "@/lib/auth";
import { getPharmacySetting } from "@/lib/services/settings-service";
import { SettingsClient } from "@/components/settings/settings-client";

export const metadata: Metadata = {
  title: "Cài đặt nhà thuốc",
};

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requirePageUser(["ADMIN"]);
  const setting = await getPharmacySetting();
  return <SettingsClient initialSetting={setting} />;
}
