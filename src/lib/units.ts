/**
 * Einheiten freier Rechnungspositionen: UN/ECE-Code für die E-Rechnung, Kürzel fürs
 * PDF. Alles, was kein Code aus dieser Liste ist, gilt als selbst getippte Einheit.
 */
export const UNITS = [
  { code: "C62", label: "Stück", one: "Stk", many: "Stk" },
  { code: "HUR", label: "Stunde", one: "Std.", many: "Std." },
  { code: "DAY", label: "Tag", one: "Tag", many: "Tage" },
  { code: "MON", label: "Monat", one: "Monat", many: "Monate" },
  { code: "ANN", label: "Jahr", one: "Jahr", many: "Jahre" },
  { code: "LS", label: "pauschal", one: "pausch.", many: "pausch." },
] as const;

const known = (unit: string) => UNITS.find((u) => u.code === unit);

export function unitShort(unit: string, quantity: number) {
  const entry = known(unit);
  if (!entry) return unit;
  return Math.abs(quantity) === 1 ? entry.one : entry.many;
}

/** Die E-Rechnung erlaubt nur Codes: eigene Einheiten zählen dort als "Stück" */
export const unitCode = (unit: string | undefined) => (unit && known(unit)?.code) || "C62";

export const customUnit = (unit: string | undefined) => (unit && !known(unit) ? unit : null);
