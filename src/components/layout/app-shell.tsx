"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Pill,
  Package,
  PackagePlus,
  ClipboardCheck,
  ShoppingCart,
  History,
  Users,
  Settings,
  Menu,
  X,
  Leaf,
  KeyRound,
  LogOut,
  ShieldCheck,
  User as UserIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatFullDateVn } from "@/lib/date-vn";
import { ROLE_LABELS, type AuthUserDTO } from "@/lib/validations/auth";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChangePasswordDialog } from "@/components/auth/change-password-dialog";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Tổng quan",
    icon: LayoutDashboard,
  },
  {
    href: "/medicines",
    label: "Danh mục thuốc",
    icon: Pill,
  },
  {
    href: "/combos",
    label: "Đơn liều mẫu",
    icon: Package,
  },
  {
    href: "/imports",
    label: "Nhập kho",
    icon: PackagePlus,
    adminOnly: true,
  },
  {
    href: "/opening-stock",
    label: "Kiểm kê / Tồn đầu kỳ",
    icon: ClipboardCheck,
    adminOnly: true,
  },
  {
    href: "/pos",
    label: "Bán hàng (POS)",
    icon: ShoppingCart,
  },
  {
    href: "/transactions",
    label: "Lịch sử giao dịch",
    icon: History,
  },
  {
    href: "/users",
    label: "Quản lý tài khoản",
    icon: Users,
    adminOnly: true,
  },
  {
    href: "/settings",
    label: "Cài đặt nhà thuốc",
    icon: Settings,
    adminOnly: true,
  },
];

export function AppShell({
  user,
  children,
}: {
  user: AuthUserDTO | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Trang đăng nhập hoặc khi chưa có phiên -> hiển thị gọn không có Sidebar/Header
  if (pathname === "/login" || !user) {
    return <>{children}</>;
  }

  const isAdmin = user.role === "ADMIN";
  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.adminOnly || isAdmin
  );

  const currentNav =
    visibleNavItems.find((item) =>
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
    ) ?? visibleNavItems[0];

  const todayFormatted = formatFullDateVn();
  const userInitial = (user.fullName.trim().charAt(0) || "U").toUpperCase();

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      setLoggingOut(false);
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-foreground print:block print:min-h-0 print:bg-white">
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/35 backdrop-blur-[1px] lg:hidden print:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-[264px] bg-white border-r border-slate-200/80 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 print:hidden",
          mobileOpen ? "translate-x-0 shadow-xl" : "-translate-x-full"
        )}
      >
        {/* Brand */}
        <div className="h-[68px] px-4 flex items-center justify-between border-b border-slate-100">
          <Link
            href="/"
            className="flex items-center gap-3 min-w-0"
            onClick={() => setMobileOpen(false)}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-600 to-emerald-600 text-white shadow-sm shadow-teal-600/20">
              <Leaf className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold leading-tight tracking-tight text-slate-900 truncate">
                Nhà thuốc Trường Thọ
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                Hệ thống quản lý kho &amp; POS
              </p>
            </div>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden shrink-0"
            onClick={() => setMobileOpen(false)}
            aria-label="Đóng menu"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition-all",
                  active
                    ? "bg-teal-50 text-teal-800 font-semibold ring-1 ring-inset ring-teal-200/80 shadow-2xs"
                    : "text-slate-600 font-medium hover:bg-slate-100/80 hover:text-slate-900"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0 transition-colors",
                    active ? "text-teal-600" : "text-slate-400"
                  )}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* User info & actions */}
        <div className="border-t border-slate-100 p-3 bg-slate-50/70">
          <div className="rounded-xl border border-slate-200/80 bg-white p-3 space-y-2.5 shadow-2xs">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-50 border border-teal-200/80 text-xs font-bold text-teal-800">
                {userInitial}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {user.fullName}
                </p>
                <p className="text-[11px] font-mono text-slate-500 truncate">
                  @{user.username}
                </p>
              </div>
              <Badge
                variant={isAdmin ? "default" : "secondary"}
                className="text-[10px] px-1.5 py-0.5 shrink-0 gap-1"
              >
                {isAdmin ? (
                  <ShieldCheck className="h-3 w-3" />
                ) : (
                  <UserIcon className="h-3 w-3" />
                )}
                {ROLE_LABELS[user.role]}
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-xs h-8 px-2"
                onClick={() => {
                  setMobileOpen(false);
                  setChangePasswordOpen(true);
                }}
              >
                <KeyRound className="h-3.5 w-3.5" />
                Đổi MK
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-xs h-8 px-2 text-red-600 hover:text-red-700 hover:bg-red-50"
                disabled={loggingOut}
                onClick={() => void handleLogout()}
              >
                <LogOut className="h-3.5 w-3.5" />
                {loggingOut ? "..." : "Đăng xuất"}
              </Button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 print:block">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-[68px] bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 lg:px-6 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden shrink-0"
              onClick={() => setMobileOpen(true)}
              aria-label="Mở menu"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <div className="min-w-0">
              <h1 className="text-base lg:text-lg font-bold tracking-tight text-slate-900 truncate">
                {currentNav.label}
              </h1>
              <p className="hidden sm:block text-[11px] text-slate-500 truncate">
                Nhà thuốc Trường Thọ • Hệ thống quản lý kho &amp; POS
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              suppressHydrationWarning
              className="hidden md:inline-flex items-center rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-xs text-slate-600 mr-1 capitalize"
            >
              {todayFormatted}
            </span>
            {isAdmin && (
              <Link
                href="/imports"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "hidden sm:inline-flex"
                )}
              >
                <PackagePlus className="h-4 w-4 text-teal-600" />
                Nhập kho
              </Link>
            )}
            <Link href="/pos" className={buttonVariants({ size: "sm" })}>
              <ShoppingCart className="h-4 w-4" />
              Bán hàng
            </Link>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto print:p-0 print:max-w-none">
          {children}
        </main>
      </div>

      {/* Modal Đổi mật khẩu */}
      <ChangePasswordDialog
        open={changePasswordOpen}
        onOpenChange={setChangePasswordOpen}
      />
    </div>
  );
}
