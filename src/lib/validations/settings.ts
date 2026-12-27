import { z } from "zod";

export const VIETQR_BANKS = [
  { code: "VCB", name: "Vietcombank (VCB)" },
  { code: "MB", name: "MB Bank (MB)" },
  { code: "ACB", name: "ACB (ACB)" },
  { code: "BIDV", name: "BIDV (BIDV)" },
  { code: "ICB", name: "VietinBank (ICB)" },
  { code: "TCB", name: "Techcombank (TCB)" },
  { code: "VPB", name: "VPBank (VPB)" },
  { code: "AGR", name: "Agribank (AGR)" },
  { code: "TPB", name: "TPBank (TPB)" },
  { code: "STB", name: "Sacombank (STB)" },
  { code: "HDB", name: "HDBank (HDB)" },
  { code: "VIB", name: "VIB (VIB)" },
  { code: "SHB", name: "SHB (SHB)" },
  { code: "MSB", name: "MSB (MSB)" },
  { code: "OCB", name: "OCB (OCB)" },
  { code: "LPB", name: "LPBank (LPB)" },
  { code: "SEAB", name: "SeABank (SEAB)" },
  { code: "EIB", name: "Eximbank (EIB)" },
  { code: "CAKE", name: "CAKE by VPBank (CAKE)" },
  { code: "TIMO", name: "Timo (TIMO)" },
] as const;

const optionalNullableString = (maxLen: number, message: string) =>
  z
    .string()
    .trim()
    .max(maxLen, message)
    .optional()
    .nullable()
    .transform((v) => {
      if (!v) return null;
      const trimmed = v.trim();
      return trimmed.length > 0 ? trimmed : null;
    });

export const pharmacySettingSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Tên nhà thuốc phải có ít nhất 2 ký tự")
      .max(150, "Tên nhà thuốc tối đa 150 ký tự"),
    address: z
      .string()
      .trim()
      .max(300, "Địa chỉ tối đa 300 ký tự")
      .optional()
      .default(""),
    phone: z
      .string()
      .trim()
      .max(40, "Số điện thoại tối đa 40 ký tự")
      .optional()
      .default(""),
    gppCode: z
      .string()
      .trim()
      .max(80, "Mã GPP tối đa 80 ký tự")
      .optional()
      .default(""),
    footerNote: z
      .string()
      .trim()
      .max(400, "Lời cảm ơn tối đa 400 ký tự")
      .optional()
      .default(""),
    bankId: optionalNullableString(20, "Mã ngân hàng tối đa 20 ký tự").transform(
      (v) => (v ? v.replace(/\s+/g, "").toUpperCase() : null)
    ),
    bankAccountNumber: optionalNullableString(
      40,
      "Số tài khoản tối đa 40 ký tự"
    ).transform((v) => (v ? v.replace(/\s+/g, "") : null)),
    bankAccountName: optionalNullableString(
      120,
      "Tên chủ tài khoản tối đa 120 ký tự"
    ),
  })
  .superRefine((data, ctx) => {
    if (data.bankId && !/^[A-Z0-9]+$/.test(data.bankId)) {
      ctx.addIssue({
        code: "custom",
        path: ["bankId"],
        message: "Mã ngân hàng chỉ được chứa chữ cái và số (VD: VCB, MB, ACB).",
      });
    }
    if (data.bankAccountNumber && !/^[A-Za-z0-9]+$/.test(data.bankAccountNumber)) {
      ctx.addIssue({
        code: "custom",
        path: ["bankAccountNumber"],
        message: "Số tài khoản chỉ được chứa chữ số hoặc chữ cái không dấu.",
      });
    }
    if ((data.bankId && !data.bankAccountNumber) || (!data.bankId && data.bankAccountNumber)) {
      ctx.addIssue({
        code: "custom",
        path: [data.bankId ? "bankAccountNumber" : "bankId"],
        message:
          "Vui lòng nhập đầy đủ cả Mã ngân hàng và Số tài khoản để kích hoạt VietQR.",
      });
    }
  });

export type PharmacySettingInput = z.infer<typeof pharmacySettingSchema>;

export interface PharmacySettingDTO {
  name: string;
  address: string;
  phone: string;
  gppCode: string;
  footerNote: string;
  bankId: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
}

export const DEFAULT_PHARMACY_SETTING: PharmacySettingDTO = {
  name: "Nhà thuốc PharmaStock",
  address: "",
  phone: "",
  gppCode: "",
  footerNote:
    "Cảm ơn quý khách đã mua hàng! Vui lòng kiểm tra thuốc và hạn sử dụng trước khi rời quầy.",
  bankId: null,
  bankAccountNumber: null,
  bankAccountName: null,
};

export function hasVietQrConfig(
  setting: Pick<PharmacySettingDTO, "bankId" | "bankAccountNumber">
): boolean {
  return Boolean(setting.bankId?.trim() && setting.bankAccountNumber?.trim());
}

export function buildVietQrUrl(params: {
  bankId: string;
  bankAccountNumber: string;
  bankAccountName?: string | null;
  amount: number;
  addInfo: string;
}): string {
  const bankId = encodeURIComponent(params.bankId.trim().toUpperCase());
  const accountNo = encodeURIComponent(params.bankAccountNumber.trim());
  const amount = Math.max(0, Math.round(params.amount));
  const addInfo = encodeURIComponent(params.addInfo.trim());
  const accountName = encodeURIComponent((params.bankAccountName ?? "").trim());

  return `https://img.vietqr.io/image/${bankId}-${accountNo}-compact2.png?amount=${amount}&addInfo=${addInfo}&accountName=${accountName}`;
}
