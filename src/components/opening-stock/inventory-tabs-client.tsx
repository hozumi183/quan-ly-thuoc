"use client";

import React, { useState } from "react";
import { ClipboardCheck, Scale } from "lucide-react";
import type {
  ImportReceiptDTO,
  MedicineOptionDTO,
} from "@/lib/validations/import";
import type { OpeningStockReportDTO } from "@/lib/services/opening-stock-service";
import type {
  AuditBatchDTO,
  InventoryAuditDTO,
} from "@/lib/validations/audit";
import { OpeningStockClient } from "@/components/opening-stock/opening-stock-client";
import { AuditClient } from "@/components/opening-stock/audit-client";

interface InventoryTabsClientProps {
  initialOpeningReceipts: ImportReceiptDTO[];
  initialMedicines: MedicineOptionDTO[];
  initialOpeningReport: OpeningStockReportDTO;
  initialAuditBatches: AuditBatchDTO[];
  initialAudits: InventoryAuditDTO[];
}

type ActiveTab = "opening" | "audit";

export function InventoryTabsClient({
  initialOpeningReceipts,
  initialMedicines,
  initialOpeningReport,
  initialAuditBatches,
  initialAudits,
}: InventoryTabsClientProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("opening");
  const [dataVersion, setDataVersion] = useState(0);

  function handleDataChanged() {
    setDataVersion((v) => v + 1);
  }

  return (
    <div className="space-y-5">
      {/* Thanh chuyển 2 tab nghiệp vụ */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("opening")}
          className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
            activeTab === "opening"
              ? "border-primary bg-primary text-primary-foreground shadow-xs"
              : "border-border bg-card text-muted-foreground hover:bg-muted"
          }`}
        >
          <ClipboardCheck className="h-4 w-4" />
          Tồn đầu kỳ &amp; Đối chiếu
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("audit")}
          className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
            activeTab === "audit"
              ? "border-primary bg-primary text-primary-foreground shadow-xs"
              : "border-border bg-card text-muted-foreground hover:bg-muted"
          }`}
        >
          <Scale className="h-4 w-4" />
          Kiểm kê thực tế (Cân bằng kho)
        </button>
      </div>

      {/* Luôn mount cả 2 tab, ẩn tab không chọn để không mất số liệu đang nhập dở */}
      <div className={activeTab === "opening" ? "" : "hidden"}>
        <OpeningStockClient
          initialReceipts={initialOpeningReceipts}
          initialMedicines={initialMedicines}
          initialReport={initialOpeningReport}
          dataVersion={dataVersion}
          onDataChanged={handleDataChanged}
        />
      </div>

      <div className={activeTab === "audit" ? "" : "hidden"}>
        <AuditClient
          initialBatches={initialAuditBatches}
          initialAudits={initialAudits}
          dataVersion={dataVersion}
          onDataChanged={handleDataChanged}
        />
      </div>
    </div>
  );
}
