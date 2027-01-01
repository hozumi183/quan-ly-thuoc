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
    const normalizedName =
      !row.name?.trim() || row.name.trim() === "Nhà thuốc PharmaStock"
        ? DEFAULT_PHARMACY_SETTING.name
        : row.name;
    return {
      name: normalizedName,
      address: row.address,
      phone: row.phone,
      gppCode: row.gppCode,
      footerNote: row.footerNote,
      bankId: row.bankId ?? null,
      bankAccountNumber: row.bankAccountNumber ?? null,
      bankAccountName: row.bankAccountName ?? null,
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
      bankId: input.bankId ?? null,
      bankAccountNumber: input.bankAccountNumber ?? null,
      bankAccountName: input.bankAccountName ?? null,
    },
    create: {
      id: DEFAULT_SETTING_ID,
      name: input.name,
      address: input.address,
      phone: input.phone,
      gppCode: input.gppCode,
      footerNote: input.footerNote,
      bankId: input.bankId ?? null,
      bankAccountNumber: input.bankAccountNumber ?? null,
      bankAccountName: input.bankAccountName ?? null,
    },
  });

  return {
    name: saved.name,
    address: saved.address,
    phone: saved.phone,
    gppCode: saved.gppCode,
    footerNote: saved.footerNote,
    bankId: saved.bankId ?? null,
    bankAccountNumber: saved.bankAccountNumber ?? null,
    bankAccountName: saved.bankAccountName ?? null,
  };
}
