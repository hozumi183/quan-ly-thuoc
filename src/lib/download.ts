/**
 * Tải file Excel/CSV từ API bằng fetch + Blob + thẻ <a> ẩn.
 * Nếu API trả lỗi (401/403/400/500), đọc message JSON và ném Error để hiện Toast
 * thay vì điều hướng trình duyệt ra trang JSON trắng.
 */
export async function downloadFileFromApi(
  url: string,
  fallbackFilename: string
): Promise<void> {
  const res = await fetch(url, { cache: "no-store" });

  if (!res.ok) {
    let message = "Không thể xuất file. Vui lòng thử lại.";
    try {
      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.includes("application/json")) {
        const data = await res.json();
        if (typeof data?.error === "string" && data.error.trim()) {
          message = data.error;
        }
      }
    } catch {
      // Bỏ qua lỗi parse body
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  const disposition = res.headers.get("content-disposition") ?? "";
  const filenameMatch = /filename\*?=(?:UTF-8''|")?([^";\n]+)"?/i.exec(
    disposition
  );
  const filename = filenameMatch?.[1]
    ? decodeURIComponent(filenameMatch[1].trim())
    : fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
