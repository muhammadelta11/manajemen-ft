/** Normalisasi nomor WhatsApp Indonesia → digit internasional (62…). */
export function toWaNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("@")) return null; // email — bukan WA

  let digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith("8")) digits = `62${digits}`;
  else if (digits.startsWith("620")) digits = `62${digits.slice(3)}`;

  if (!digits.startsWith("62") || digits.length < 11 || digits.length > 15) return null;
  return digits;
}

export function waChatUrl(phone: string | null | undefined, text: string) {
  const n = toWaNumber(phone);
  const q = encodeURIComponent(text);
  return n ? `https://wa.me/${n}?text=${q}` : `https://wa.me/?text=${q}`;
}
