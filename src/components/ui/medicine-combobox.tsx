"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn, normalizeVietnamese } from "@/lib/utils";
import type { MedicineOptionDTO } from "@/lib/validations/import";

interface MedicineComboboxProps {
  medicines: MedicineOptionDTO[];
  value: string;
  onChange: (medicineId: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

const MAX_DROPDOWN_ITEMS = 50;

export function MedicineCombobox({
  medicines,
  value,
  onChange,
  placeholder = "Gõ tên hoặc mã thuốc...",
  disabled = false,
}: MedicineComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightIdx, setHighlightIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedMedicine = useMemo(
    () => medicines.find((m) => m.id === value) ?? null,
    [medicines, value]
  );

  // Chuẩn bị trước chuỗi không dấu 1 lần khi danh sách thuốc thay đổi (nhanh cho 2.000 thuốc)
  const indexedMedicines = useMemo(
    () =>
      medicines.map((m) => ({
        med: m,
        searchBlob: normalizeVietnamese(
          `${m.code} ${m.barcode ?? ""} ${(m.units ?? []).map((u) => u.barcode ?? "").join(" ")} ${m.name} ${m.activeIngredient} ${m.unit}`
        ),
      })),
    [medicines]
  );

  const filtered = useMemo(() => {
    const nq = normalizeVietnamese(query);
    if (!nq) return indexedMedicines.map((i) => i.med);
    return indexedMedicines
      .filter((item) => item.searchBlob.includes(nq))
      .map((item) => item.med);
  }, [indexedMedicines, query]);

  const visibleItems = useMemo(
    () => filtered.slice(0, MAX_DROPDOWN_ITEMS),
    [filtered]
  );

  function openDropdown() {
    setHighlightIdx(0);
    setOpen(true);
  }

  function closeDropdown() {
    setOpen(false);
    setQuery("");
    setHighlightIdx(0);
  }

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setQuery("");
        setHighlightIdx(0);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  function selectMedicine(id: string) {
    onChange(id);
    closeDropdown();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIdx((prev) =>
        Math.min(prev + 1, Math.max(0, visibleItems.length - 1))
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIdx((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const raw = query.trim().toLowerCase();
      const exactMatch = raw
        ? medicines.find(
            (m) =>
              (m.barcode && m.barcode.toLowerCase() === raw) ||
              m.code.toLowerCase() === raw ||
              (m.units ?? []).some(
                (u) => u.barcode && u.barcode.toLowerCase() === raw
              )
          )
        : undefined;
      const chosen = exactMatch ?? visibleItems[highlightIdx];
      if (chosen) selectMedicine(chosen.id);
    } else if (e.key === "Escape") {
      e.preventDefault();
      closeDropdown();
    }
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        disabled={disabled}
        onClick={() => (open ? closeDropdown() : openDropdown())}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-card px-2.5 py-1 text-left text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer",
          !selectedMedicine && "text-muted-foreground"
        )}
      >
        <span className="truncate">
          {selectedMedicine
            ? `[${selectedMedicine.code}] ${selectedMedicine.name} (${selectedMedicine.unit})`
            : placeholder}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1 min-w-[280px] rounded-lg border border-border bg-popover text-popover-foreground shadow-lg">
          <div className="flex items-center gap-1.5 border-b border-border px-2.5 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHighlightIdx(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Gõ tên, mã, mã vạch hoặc hoạt chất..."
              className="w-full bg-transparent text-xs outline-none placeholder:text-muted-foreground"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label="Xóa từ khóa"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="max-h-60 overflow-y-auto py-1">
            {visibleItems.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                Không tìm thấy thuốc phù hợp.
              </div>
            ) : (
              visibleItems.map((m, idx) => {
                const isSelected = m.id === value;
                const isHighlighted = idx === highlightIdx;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onClick={() => selectMedicine(m.id)}
                    className={cn(
                      "flex w-full items-start justify-between gap-2 px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer",
                      isHighlighted && "bg-accent text-accent-foreground",
                      isSelected && "font-medium"
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate">
                        <span className="font-mono font-semibold text-primary">
                          {m.code}
                        </span>{" "}
                        <span>{m.name}</span>{" "}
                        <span className="text-muted-foreground">
                          ({m.unit})
                        </span>
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {m.activeIngredient}
                        {m.barcode ? ` • BC: ${m.barcode}` : ""}
                      </div>
                    </div>
                    {isSelected && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-primary mt-0.5" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {filtered.length > MAX_DROPDOWN_ITEMS && (
            <div className="border-t border-border px-2.5 py-1.5 text-[11px] text-muted-foreground">
              Hiển thị {MAX_DROPDOWN_ITEMS} / {filtered.length} thuốc — gõ thêm
              để lọc chính xác hơn.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
