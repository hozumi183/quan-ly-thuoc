"use client";

import React, { useState } from "react";
import {
  UserPlus,
  KeyRound,
  Lock,
  Unlock,
  ShieldCheck,
  User as UserIcon,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import {
  ROLE_LABELS,
  type AdminUserItemDTO,
  type UserRole,
} from "@/lib/validations/auth";
import { formatDateTime } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface UsersClientProps {
  initialUsers: AdminUserItemDTO[];
  currentUserId: string;
}

export function UsersClient({
  initialUsers,
  currentUserId,
}: UsersClientProps) {
  const [users, setUsers] = useState<AdminUserItemDTO[]>(initialUsers);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Create user modal
  const [createOpen, setCreateOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("STAFF");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<AdminUserItemDTO | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Toggling active state
  const [togglingId, setTogglingId] = useState<string | null>(null);

  async function refreshUsers() {
    const res = await fetch("/api/users", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setUsers(data.users);
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          fullName: fullName.trim(),
          password,
          role,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setCreateError(data.error ?? "Không thể tạo tài khoản.");
        return;
      }

      setCreateOpen(false);
      setUsername("");
      setFullName("");
      setPassword("");
      setRole("STAFF");
      await refreshUsers();
      setNotice({
        type: "success",
        text: `Đã tạo tài khoản "${data.user.username}" (${ROLE_LABELS[data.user.role as UserRole]}).`,
      });
    } catch {
      setCreateError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(target: AdminUserItemDTO) {
    setNotice(null);
    setTogglingId(target.id);
    try {
      const nextActive = !target.isActive;
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: target.id, isActive: nextActive }),
      });

      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error ?? "Không thể cập nhật trạng thái tài khoản.",
        });
        return;
      }

      await refreshUsers();
      setNotice({
        type: "success",
        text: nextActive
          ? `Đã mở khóa tài khoản "${target.username}".`
          : `Đã khóa tài khoản "${target.username}".`,
      });
    } catch {
      setNotice({
        type: "error",
        text: "Lỗi kết nối máy chủ khi cập nhật tài khoản.",
      });
    } finally {
      setTogglingId(null);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    setResetting(true);

    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: resetTarget.id,
          newPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setResetError(data.error ?? "Không thể đặt lại mật khẩu.");
        return;
      }

      const targetName = resetTarget.username;
      setResetTarget(null);
      setNewPassword("");
      setNotice({
        type: "success",
        text: `Đã đặt lại mật khẩu mới cho tài khoản "${targetName}".`,
      });
    } catch {
      setResetError("Lỗi kết nối máy chủ.");
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm ${
            notice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs underline cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base">
                Danh sách tài khoản ({users.length})
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Phân quyền Chủ nhà thuốc (toàn quyền) và Dược sĩ bán hàng (POS,
                xem danh mục &amp; lịch sử).
              </p>
            </div>
            <Button
              onClick={() => {
                setCreateError(null);
                setCreateOpen(true);
              }}
            >
              <UserPlus className="h-4 w-4" />
              Tạo tài khoản mới
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tài khoản</TableHead>
                <TableHead>Họ tên</TableHead>
                <TableHead>Vai trò</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead className="text-right">HĐ bán / Phiếu nhập</TableHead>
                <TableHead>Ngày tạo</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => {
                const isSelf = u.id === currentUserId;
                return (
                  <TableRow key={u.id}>
                    <TableCell className="font-mono text-xs font-semibold text-primary">
                      {u.username}
                      {isSelf && (
                        <span className="ml-1.5 text-[10px] font-sans font-normal text-muted-foreground">
                          (Bạn)
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm font-medium">
                      {u.fullName}
                    </TableCell>
                    <TableCell>
                      {u.role === "ADMIN" ? (
                        <Badge variant="default" className="gap-1">
                          <ShieldCheck className="h-3 w-3" />
                          {ROLE_LABELS.ADMIN}
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="gap-1">
                          <UserIcon className="h-3 w-3" />
                          {ROLE_LABELS.STAFF}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {u.isActive ? (
                        <Badge variant="success">Đang hoạt động</Badge>
                      ) : (
                        <Badge variant="destructive">Đã khóa</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-xs whitespace-nowrap">
                      {u.saleInvoicesCount} HĐ • {u.importReceiptsCount} phiếu
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {formatDateTime(u.createdAt)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setResetError(null);
                            setNewPassword("");
                            setResetTarget(u);
                          }}
                          title="Đặt lại mật khẩu"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          Đặt lại MK
                        </Button>
                        {!isSelf && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={togglingId === u.id}
                            onClick={() => void handleToggleActive(u)}
                            className={
                              u.isActive
                                ? "text-red-600 hover:text-red-700 hover:bg-red-50"
                                : "text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50"
                            }
                          >
                            {u.isActive ? (
                              <>
                                <Lock className="h-3.5 w-3.5" />
                                Khóa
                              </>
                            ) : (
                              <>
                                <Unlock className="h-3.5 w-3.5" />
                                Mở khóa
                              </>
                            )}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Dialog Tạo tài khoản mới */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogHeader onClose={() => setCreateOpen(false)}>
          <DialogTitle>Tạo tài khoản mới</DialogTitle>
          <DialogDescription>
            Tạo tài khoản cho Dược sĩ đứng quầy hoặc Chủ nhà thuốc.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleCreateUser} className="flex flex-col flex-1 min-h-0">
          <DialogBody className="space-y-4">
            {createError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {createError}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="new-username">Tên đăng nhập *</Label>
              <Input
                id="new-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="VD: duocsi1"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-fullname">Họ tên hiển thị *</Label>
              <Input
                id="new-fullname"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="VD: Nguyễn Thị Lan"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-password">Mật khẩu ban đầu *</Label>
              <Input
                id="new-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tối thiểu 6 ký tự"
                minLength={6}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-role">Vai trò *</Label>
              <select
                id="new-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="flex h-9 w-full rounded-md border border-input bg-card px-2.5 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="STAFF">
                  Dược sĩ (Bán hàng POS, xem danh mục &amp; lịch sử)
                </option>
                <option value="ADMIN">Chủ nhà thuốc (Toàn quyền quản trị)</option>
              </select>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateOpen(false)}
              disabled={creating}
            >
              Hủy
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? "Đang tạo..." : "Tạo tài khoản"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      {/* Dialog Đặt lại mật khẩu */}
      <Dialog
        open={Boolean(resetTarget)}
        onOpenChange={(open) => !open && setResetTarget(null)}
      >
        <DialogHeader onClose={() => setResetTarget(null)}>
          <DialogTitle>
            Đặt lại mật khẩu — {resetTarget?.username}
          </DialogTitle>
          <DialogDescription>
            Tài khoản: {resetTarget?.fullName}. Nhập mật khẩu mới (tối thiểu 6
            ký tự).
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleResetPassword}
          className="flex flex-col flex-1 min-h-0"
        >
          <DialogBody className="space-y-4">
            {resetError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {resetError}
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="reset-new-password">Mật khẩu mới *</Label>
              <Input
                id="reset-new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Tối thiểu 6 ký tự"
                minLength={6}
                required
              />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setResetTarget(null)}
              disabled={resetting}
            >
              Hủy
            </Button>
            <Button type="submit" disabled={resetting}>
              {resetting ? "Đang lưu..." : "Xác nhận đặt lại"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
}
