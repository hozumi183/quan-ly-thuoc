"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Building2, Save, Printer } from "lucide-react";
import type { PharmacySettingDTO } from "@/lib/validations/settings";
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
  const [saving, setSaving] = useState(false);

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
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Không thể lưu thông tin nhà thuốc.");
        return;
      }

      router.refresh();
      toast.success("Đã lưu cấu hình thông tin nhà thuốc.");
    } catch {
      toast.error("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <Card className="lg:col-span-7">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" />
            Thông tin nhà thuốc (In trên hóa đơn)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="setting-name">Tên nhà thuốc *</Label>
              <Input
                id="setting-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Nhà thuốc An Khang"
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

            <div className="pt-2">
              <Button type="submit" disabled={saving}>
                <Save className="h-4 w-4" />
                {saving ? "Đang lưu..." : "Lưu cấu hình"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Xem trước đầu/cuối mẫu in hóa đơn K80 */}
      <Card className="lg:col-span-5">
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
                {name.trim() || "Nhà thuốc PharmaStock"}
              </p>
              {address.trim() && <p className="text-[10px]">{address.trim()}</p>}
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
    </div>
  );
}
