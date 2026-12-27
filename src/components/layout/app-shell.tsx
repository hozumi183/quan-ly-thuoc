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
  Cross,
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
    <div className="min-h-screen flex bg-background text-foreground print:block print:min-h-0 print:bg-white">
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden print:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-64 bg-card border-r border-border flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 print:hidden",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Brand */}
        <div className="h-16 px-5 flex items-center justify-between border-b border-border">
          <Link
            href="/"
            className="flex items-center gap-2.5"
            onClick={() => setMobileOpen(false)}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <Cross className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight tracking-tight">
                PharmaStock
              </p>
              <p className="text-[11px] text-muted-foreground">
                Quản lý Kho Thuốc
              </p>
            </div>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMobileOpen(false)}
            aria-label="Đóng menu"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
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
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* User info & actions */}
        <div className="border-t border-border p-3 space-y-2.5 bg-muted/20">
          <div className="flex items-start justify-between gap-2 px-1">
            <div className="min-w-0">
              <p className="text-xs font-semibold truncate">{user.fullName}</p>
              <p className="text-[11px] font-mono text-muted-foreground truncate">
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

          <div className="grid grid-cols-2 gap-1.5">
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
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 print:block">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-16 bg-card/90 backdrop-blur border-b border-border px-4 lg:px-6 flex items-center justify-between gap-4 print:hidden">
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
              <h1 className="text-base lg:text-lg font-semibold truncate">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              suppressHydrationWarning
              className="hidden md:inline-block text-xs text-muted-foreground mr-1 capitalize"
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
                <PackagePlus className="h-4 w-4" />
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
