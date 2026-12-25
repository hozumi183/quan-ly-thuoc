import { z } from "zod";

export const pharmacySettingSchema = z.object({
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
});

export type PharmacySettingInput = z.infer<typeof pharmacySettingSchema>;

export interface PharmacySettingDTO {
  name: string;
  address: string;
  phone: string;
  gppCode: string;
  footerNote: string;
}

export const DEFAULT_PHARMACY_SETTING: PharmacySettingDTO = {
  name: "Nhà thuốc PharmaStock",
  address: "",
  phone: "",
  gppCode: "",
  footerNote:
    "Cảm ơn quý khách đã mua hàng! Vui lòng kiểm tra thuốc và hạn sử dụng trước khi rời quầy.",
};
