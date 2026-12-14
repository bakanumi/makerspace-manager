/** Einheiten freier Rechnungspositionen: UN/ECE-Code für die E-Rechnung, Kürzel fürs PDF */
export const UNITS = [
  { code: "C62", label: "Stück", short: "Stk" },
  { code: "HUR", label: "Stunde", short: "Std." },
  { code: "DAY", label: "Tag", short: "Tage" },
  { code: "MON", label: "Monat", short: "Monate" },
  { code: "LS", label: "pauschal", short: "pausch." },
] as const;

export const unitCodes = UNITS.map((u) => u.code) as [string, ...string[]];

export const unitShort = (code: string | undefined) =>
  UNITS.find((u) => u.code === code)?.short ?? "";
