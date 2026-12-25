"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Pill,
  PackagePlus,
  ClipboardCheck,
  ShoppingCart,
  History,
  Menu,
  X,
  Cross,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatFullDateVn } from "@/lib/date-vn";
import { Button } from "@/components/ui/button";

const NAV_ITEMS = [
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
    href: "/imports",
    label: "Nhập kho",
    icon: PackagePlus,
  },
  {
    href: "/opening-stock",
    label: "Kiểm kê / Tồn đầu kỳ",
    icon: ClipboardCheck,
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
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const currentNav =
    NAV_ITEMS.find((item) =>
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
    ) ?? NAV_ITEMS[0];

  const todayFormatted = formatFullDateVn();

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
          {NAV_ITEMS.map((item) => {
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
              className="hidden md:inline-block text-xs text-muted-foreground mr-2 capitalize"
            >
              {todayFormatted}
            </span>
            <Link href="/imports">
              <Button variant="outline" size="sm" className="hidden sm:inline-flex">
                <PackagePlus className="h-4 w-4" />
                Nhập kho
              </Button>
            </Link>
            <Link href="/pos">
              <Button size="sm">
                <ShoppingCart className="h-4 w-4" />
                Bán hàng
              </Button>
            </Link>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto print:p-0 print:max-w-none">
          {children}
        </main>
      </div>
    </div>
  );
}
