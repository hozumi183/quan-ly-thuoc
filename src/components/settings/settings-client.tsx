"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Building2,
  Save,
  Printer,
  QrCode,
  DatabaseBackup,
  FileSpreadsheet,
} from "lucide-react";
import {
  VIETQR_BANKS,
  buildVietQrUrl,
  type PharmacySettingDTO,
} from "@/lib/validations/settings";
import { downloadFileFromApi } from "@/lib/download";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function SettingsClient({
  initialSetting,
}: {
  initialSetting: PharmacySettingDTO;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialSetting.name);
  const [address, setAddress] = useState(initialSetting.address);
  const [phone, setPhone] = useState(initialSetting.phone);
  const [gppCode, setGppCode] = useState(initialSetting.gppCode);
  const [footerNote, setFooterNote] = useState(initialSetting.footerNote);

  // Cấu hình VietQR
  const [bankId, setBankId] = useState(initialSetting.bankId ?? "");
  const [bankAccountNumber, setBankAccountNumber] = useState(
    initialSetting.bankAccountNumber ?? ""
  );
  const [bankAccountName, setBankAccountName] = useState(
    initialSetting.bankAccountName ?? ""
  );

  const [saving, setSaving] = useState(false);
  const [backingUp, setBackingUp] = useState(false);

  const selectedBankPreset = useMemo(() => {
    const normalized = bankId.trim().toUpperCase();
    const found = VIETQR_BANKS.find((b) => b.code === normalized);
    return found ? found.code : normalized ? "__CUSTOM__" : "";
  }, [bankId]);

  const previewQrUrl = useMemo(() => {
    if (!bankId.trim() || !bankAccountNumber.trim()) return null;
    return buildVietQrUrl({
      bankId: bankId.trim(),
      bankAccountNumber: bankAccountNumber.trim(),
      bankAccountName: bankAccountName.trim(),
      amount: 100000,
      addInfo: "Thanh toan thuoc mau",
    });
  }, [bankId, bankAccountNumber, bankAccountName]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          address: address.trim(),
          phone: phone.trim(),
          gppCode: gppCode.trim(),
          footerNote: footerNote.trim(),
          bankId: bankId.trim() || null,
          bankAccountNumber: bankAccountNumber.trim() || null,
          bankAccountName: bankAccountName.trim() || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Không thể lưu thông tin nhà thuốc.");
        return;
      }

      if (data.setting) {
        setBankId(data.setting.bankId ?? "");
        setBankAccountNumber(data.setting.bankAccountNumber ?? "");
        setBankAccountName(data.setting.bankAccountName ?? "");
      }

      router.refresh();
      toast.success("Đã lưu cấu hình thông tin nhà thuốc & VietQR.");
    } catch {
      toast.error("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDownloadBackup() {
    setBackingUp(true);
    try {
      await downloadFileFromApi(
        "/api/backup/export",
        "NhaThuocTruongTho_Backup.xlsx"
      );
      toast.success("Đã tải xuống file sao lưu toàn bộ kho (.xlsx).");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Không thể sao lưu dữ liệu kho. Vui lòng thử lại."
      );
    } finally {
      setBackingUp(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-6">
          {/* Card 1: Thông tin nhà thuốc */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary" />
                Thông tin nhà thuốc (In trên hóa đơn)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="setting-name">Tên nhà thuốc *</Label>
                <Input
                  id="setting-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Nhà thuốc Trường Thọ"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="setting-address">Địa chỉ</Label>
                <Input
                  id="setting-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="VD: 123 Nguyễn Trãi, Quận 1, TP.HCM"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="setting-phone">Số điện thoại</Label>
                  <Input
                    id="setting-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="VD: 0901 234 567"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="setting-gpp">Mã chứng nhận GPP</Label>
                  <Input
                    id="setting-gpp"
                    value={gppCode}
                    onChange={(e) => setGppCode(e.target.value)}
                    placeholder="VD: GPP-HCM-01234"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="setting-footer">Lời cảm ơn cuối hóa đơn</Label>
                <textarea
                  id="setting-footer"
                  rows={3}
                  value={footerNote}
                  onChange={(e) => setFooterNote(e.target.value)}
                  placeholder="VD: Cảm ơn quý khách! Vui lòng kiểm tra thuốc trước khi rời quầy."
                  className="flex w-full rounded-md border border-input bg-card px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            </CardContent>
          </Card>

          {/* Card 2: Cấu hình tài khoản nhận Chuyển khoản (VietQR) */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <QrCode className="h-4 w-4 text-primary" />
                Cấu hình tài khoản nhận Chuyển khoản (VietQR)
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Khi nhân viên chọn thanh toán Chuyển khoản trên POS, hệ thống sẽ
                tự động tạo mã VietQR kèm đúng số tiền và nội dung thanh toán.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="setting-bank-select">
                    Chọn ngân hàng phổ biến
                  </Label>
                  <select
                    id="setting-bank-select"
                    value={selectedBankPreset}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === "__CUSTOM__") {
                        return;
                      }
                      setBankId(val);
                    }}
                    className="flex h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">-- Chưa cấu hình --</option>
                    {VIETQR_BANKS.map((bank) => (
                      <option key={bank.code} value={bank.code}>
                        {bank.name}
                      </option>
                    ))}
                    <option value="__CUSTOM__">Khác (tự nhập mã VietQR)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="setting-bank-id">Mã ngân hàng (VietQR)</Label>
                  <Input
                    id="setting-bank-id"
                    value={bankId}
                    onChange={(e) =>
                      setBankId(e.target.value.toUpperCase().replace(/\s+/g, ""))
                    }
                    placeholder="VD: VCB, MB, ACB, BIDV, TCB..."
                    maxLength={20}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="setting-bank-account">Số tài khoản</Label>
                  <Input
                    id="setting-bank-account"
                    value={bankAccountNumber}
                    onChange={(e) =>
                      setBankAccountNumber(e.target.value.replace(/\s+/g, ""))
                    }
                    placeholder="VD: 0123456789"
                    maxLength={40}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="setting-bank-name">
                    Tên chủ tài khoản (không dấu)
                  </Label>
                  <Input
                    id="setting-bank-name"
                    value={bankAccountName}
                    onChange={(e) => setBankAccountName(e.target.value)}
                    placeholder="VD: NGUYEN VAN A"
                    maxLength={120}
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center gap-3">
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4" />
                  {saving ? "Đang lưu..." : "Lưu tất cả cấu hình"}
                </Button>
                {(bankId || bankAccountNumber || bankAccountName) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setBankId("");
                      setBankAccountNumber("");
                      setBankAccountName("");
                    }}
                  >
                    Xóa thông tin ngân hàng
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </form>

        {/* Cột phải: Xem trước mẫu in K80, Xem trước VietQR & Nút Backup Excel */}
        <div className="lg:col-span-5 space-y-6">
          {/* Xem trước mẫu in hóa đơn K80 */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Printer className="h-4 w-4 text-primary" />
                Xem trước mẫu in hóa đơn (K80)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mx-auto max-w-[300px] rounded-lg border border-dashed border-border bg-white p-4 text-black text-[11px] leading-relaxed shadow-xs">
                <div className="text-center pb-2 mb-2 border-b border-dashed border-black/60">
                  <p className="text-sm font-bold uppercase">
                    {name.trim() || "Nhà thuốc Trường Thọ"}
                  </p>
                  {address.trim() && (
                    <p className="text-[10px]">{address.trim()}</p>
                  )}
                  {(phone.trim() || gppCode.trim()) && (
                    <p className="text-[10px]">
                      {[
                        phone.trim() ? `ĐT: ${phone.trim()}` : "",
                        gppCode.trim() ? `GPP: ${gppCode.trim()}` : "",
                      ]
                        .filter(Boolean)
                        .join(" • ")}
                    </p>
                  )}
                  <p className="text-xs font-semibold uppercase mt-1">
                    Hóa đơn bán lẻ
                  </p>
                </div>

                <div className="py-3 text-center text-[10px] text-neutral-500">
                  [Nội dung chi tiết thuốc, lô FEFO &amp; tổng thanh toán]
                </div>

                <div className="text-center pt-2 border-t border-dashed border-black/60 text-[10px] whitespace-pre-line">
                  {footerNote.trim() ||
                    "Cảm ơn quý khách đã mua hàng! Vui lòng kiểm tra thuốc và hạn sử dụng trước khi rời quầy."}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Xem trước mã VietQR */}
          {previewQrUrl && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <QrCode className="h-4 w-4 text-primary" />
                  Xem trước mã VietQR (mẫu 100.000đ)
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewQrUrl}
                  alt="Xem trước mã VietQR"
                  className="w-52 h-auto rounded-lg border border-border bg-white p-1 shadow-xs"
                />
                <p className="text-[11px] text-muted-foreground text-center">
                  Quét thử bằng ứng dụng ngân hàng để kiểm tra đúng số tài khoản
                  trước khi lưu.
                </p>
              </CardContent>
            </Card>
          )}

          {/* Sao lưu toàn bộ dữ liệu kho ra Excel */}
          <Card className="border-emerald-200/80 bg-emerald-50/30">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <DatabaseBackup className="h-4 w-4 text-emerald-700" />
                Sao lưu toàn bộ dữ liệu kho (Backup Excel)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground leading-relaxed">
                Xuất 1 file Excel (<code>.xlsx</code>) duy nhất gồm 3 sheet sạch
                sẽ để lưu trữ dự phòng trên máy tính hoặc Google Drive:
              </p>
              <ul className="text-xs text-muted-foreground list-disc pl-4 space-y-1">
                <li>
                  <strong className="text-foreground">Danh_muc_thuoc</strong>:
                  toàn bộ danh mục, giá nhập/bán và tồn khả dụng
                </li>
                <li>
                  <strong className="text-foreground">Ton_kho_theo_lo</strong>:
                  các lô còn tồn (&gt; 0) kèm hạn sử dụng &amp; giá nhập
                </li>
                <li>
                  <strong className="text-foreground">Lich_su_giao_dich</strong>
                  : tối đa 5.000 giao dịch kho gần nhất
                </li>
              </ul>
              <Button
                type="button"
                variant="outline"
                disabled={backingUp}
                onClick={() => void handleDownloadBackup()}
                className="w-full border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50"
              >
                <FileSpreadsheet className="h-4 w-4" />
                {backingUp
                  ? "Đang tạo file sao lưu..."
                  : "Tải file Backup toàn bộ kho (.xlsx)"}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
