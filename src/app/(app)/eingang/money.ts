/** Eingangsrechnungen können in Fremdwährung sein */
export function money(value: number | null, currency: string | null) {
  if (value === null) return "–";
  try {
    return new Intl.NumberFormat("de-DE", { style: "currency", currency: currency || "EUR" }).format(value);
  } catch {
    return `${new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2 }).format(value)} ${currency}`;
  }
}
