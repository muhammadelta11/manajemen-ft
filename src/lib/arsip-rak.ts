export const ARAH_ARSIP = [
  { id: "dekan", label: "Dekan" },
  { id: "rektor", label: "Rektor" },
  { id: "wd1", label: "Wakil Dekan I" },
  { id: "wd2", label: "Wakil Dekan II" },
  { id: "wd3", label: "Wakil Dekan III" },
  { id: "kaprodi", label: "Kaprodi" },
  { id: "tu", label: "Tata Usaha" },
] as const;

export type ArahArsip = (typeof ARAH_ARSIP)[number]["id"];

export function arahLabel(id: string | null | undefined) {
  return ARAH_ARSIP.find((row) => row.id === id)?.label ?? "Belum dikelompokkan";
}

export function parseArah(value: string | null | undefined, fallback: ArahArsip = "dekan"): ArahArsip {
  const found = ARAH_ARSIP.find((row) => row.id === value);
  return found?.id ?? fallback;
}
