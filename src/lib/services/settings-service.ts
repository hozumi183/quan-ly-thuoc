import { prisma } from "@/lib/prisma";
import {
  DEFAULT_PHARMACY_SETTING,
  type PharmacySettingDTO,
  type PharmacySettingInput,
} from "@/lib/validations/settings";

const DEFAULT_SETTING_ID = "default";

export async function getPharmacySetting(): Promise<PharmacySettingDTO> {
  try {
    const row = await prisma.pharmacySetting.findUnique({
      where: { id: DEFAULT_SETTING_ID },
    });
    if (!row) return DEFAULT_PHARMACY_SETTING;
    return {
      name: row.name,
      address: row.address,
      phone: row.phone,
      gppCode: row.gppCode,
      footerNote: row.footerNote,
    };
  } catch {
    return DEFAULT_PHARMACY_SETTING;
  }
}

export async function upsertPharmacySetting(
  input: PharmacySettingInput
): Promise<PharmacySettingDTO> {
  const saved = await prisma.pharmacySetting.upsert({
    where: { id: DEFAULT_SETTING_ID },
    update: {
      name: input.name,
      address: input.address,
      phone: input.phone,
      gppCode: input.gppCode,
      footerNote: input.footerNote,
    },
    create: {
      id: DEFAULT_SETTING_ID,
      name: input.name,
      address: input.address,
      phone: input.phone,
      gppCode: input.gppCode,
      footerNote: input.footerNote,
    },
  });

  return {
    name: saved.name,
    address: saved.address,
    phone: saved.phone,
    gppCode: saved.gppCode,
    footerNote: saved.footerNote,
  };
}
