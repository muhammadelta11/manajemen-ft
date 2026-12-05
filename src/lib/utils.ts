import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(value: Date | string | null | undefined) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(value: Date | string | null | undefined) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Nama file unduhan profesional dari perihal surat (tanpa nomor/kode teknis). */
export function fileNameFromPerihal(perihal: string | null | undefined, ext = "pdf"): string {
  const base =
    (perihal ?? "")
      .normalize("NFKC")
      .replace(/[\/\\:*?"<>|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\.pdf$/i, "")
      .slice(0, 120) || "Surat";
  return `${base}.${ext.replace(/^\./, "")}`;
}

/** Header Content-Disposition yang mendukung nama berhuruf/spasi Indonesia. */
export function contentDisposition(filename: string, disposition: "inline" | "attachment" = "inline") {
  const ascii =
    filename
      .normalize("NFKD")
      .replace(/[^\x20-\x7E]/g, "")
      .replace(/[\/\\:*?"<>|]+/g, "-")
      .replace(/\s+/g, " ")
      .trim() || "Surat.pdf";
  const encoded = encodeURIComponent(filename);
  return `${disposition}; filename="${ascii.replace(/"/g, "")}"; filename*=UTF-8''${encoded}`;
}
