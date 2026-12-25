import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireAuth } from "@/lib/auth";

export async function GET() {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;
  const headers = [
    "Mã thuốc",
    "Tên thuốc",
    "Hoạt chất",
    "ĐVT",
    "Giá bán (VNĐ)",
    "Số lô",
    "Hạn sử dụng (DD/MM/YYYY)",
    "Số lượng",
    "Giá vốn (VNĐ)",
  ];

  const sampleRows: (string | number)[][] = [
    [
      "TH0001",
      "Hapacol 500mg",
      "Paracetamol 500mg",
      "Hộp",
      25000,
      "LOT-TDK-01",
      "30/06/2027",
      50,
      18000,
    ],
    [
      "TH0009",
      "Panadol Extra 500mg",
      "Paracetamol 500mg, Caffeine 65mg",
      "Hộp",
      35000,
      "LOT-TDK-02",
      "15/09/2027",
      30,
      26000,
    ],
  ];

  const aoa: (string | number)[][] = [headers, ...sampleRows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Ép kiểu chuỗi Text (@) cho cột Hạn sử dụng (cột G, index 6) cho 2 dòng mẫu + 500 dòng trống
  const BLANK_TEXT_ROWS = 500;
  const totalFormattedRows = aoa.length + BLANK_TEXT_ROWS;

  for (let r = 1; r < totalFormattedRows; r++) {
    const addr = XLSX.utils.encode_cell({ r, c: 6 });
    const existing = ws[addr];
    if (existing) {
      existing.t = "s";
      existing.v = String(existing.v ?? "");
      existing.z = "@";
    } else {
      ws[addr] = { t: "s", v: "", z: "@" };
    }
  }

  ws["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: totalFormattedRows - 1, c: headers.length - 1 },
  });

  ws["!cols"] = [
    { wch: 14 },
    { wch: 28 },
    { wch: 30 },
    { wch: 10 },
    { wch: 16 },
    { wch: 18 },
    { wch: 26 },
    { wch: 14 },
    { wch: 16 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "MauTonDauKy");

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="mau-ton-dau-ky.xlsx"`,
    },
  });
}
