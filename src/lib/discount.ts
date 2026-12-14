/** Rabatt in Cent, höchstens so hoch wie die Zwischensumme */
export function discountCentsFor(type: "PERCENT" | "FIXED", value: number, subtotalCents: number) {
  const raw = type === "PERCENT" ? (subtotalCents * value) / 100 : value * 100;
  return Math.min(Math.round(raw + 1e-7), subtotalCents);
}
