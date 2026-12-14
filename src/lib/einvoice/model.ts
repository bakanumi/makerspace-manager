import {
  VatCategoryCode,
  DocumentTypeCode,
  type FacturXInvoiceInput,
  type TradePartyInput,
} from "@stackforge-eu/factur-x";
import { customUnit, unitCode } from "@/lib/units";

/**
 * Alle Angaben einer ausgestellten Rechnung. Daraus entstehen PDF und XML, und das
 * Objekt wird mit der Rechnung gespeichert. Beträge in Cent, Vorzeichen wie gebucht
 * (bei Korrekturrechnungen negativ).
 */
export type InvoiceModel = {
  number: string;
  issueDate: string; // JJJJ-MM-TT
  /** Leistungsdatum; fehlt bei früher gespeicherten Rechnungen */
  serviceDate?: string;
  dueDate: string | null;
  correctionOf: { number: string; issueDate: string } | null;
  taxMode: "KLEINUNTERNEHMER" | "REGELBESTEUERUNG";
  vatRatePercent: number;
  seller: Party;
  buyer: Party & { customerNumber: number | null };
  lines: {
    name: string;
    quantity: number;
    unitPriceCents: number;
    material: string | null;
    color: string | null;
    /** nur bei frei erfassten Positionen */
    unit?: string;
    description?: string | null;
  }[];
  discountCents: number;
  voucherCents: number;
  shippingCents: number;
  netCents: number;
  vatCents: number;
  grossCents: number;
  payment: { iban: string | null; bic: string | null; accountName: string | null };
};

export type Party = {
  name: string;
  addressLine1: string | null;
  addressLine2: string | null;
  postalCode: string | null;
  city: string | null;
  country: string;
  email: string | null;
  phone: string | null;
  taxId: string | null;
};

export const KLEINUNTERNEHMER_HINWEIS =
  "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet (Kleinunternehmer).";

const COUNTRY_CODES: Record<string, string> = {
  deutschland: "DE",
  germany: "DE",
  österreich: "AT",
  oesterreich: "AT",
  austria: "AT",
  schweiz: "CH",
  switzerland: "CH",
  liechtenstein: "LI",
  niederlande: "NL",
  belgien: "BE",
  luxemburg: "LU",
  frankreich: "FR",
  italien: "IT",
  spanien: "ES",
  portugal: "PT",
  polen: "PL",
  tschechien: "CZ",
  dänemark: "DK",
  schweden: "SE",
};

export function countryCode(country: string): string | null {
  const value = country.trim();
  if (/^[A-Z]{2}$/.test(value)) return value;
  return COUNTRY_CODES[value.toLowerCase()] ?? null;
}

export const cents = (value: number) => Math.round(value * 100);

/** Zeilenbetrag in Cent. Kaufmännisch gerundet, bei Storno exakt das Negative. */
export function lineCents(line: { quantity: number; unitPriceCents: number }) {
  const value = line.quantity * line.unitPriceCents;
  return Math.sign(value) * Math.round(Math.abs(value) + 1e-7);
}

/** USt. kaufmännisch gerundet, auf ganzzahligen Cent gerechnet */
export function vatCentsFor(netCents: number, ratePercent: number) {
  const sign = netCents < 0 ? -1 : 1;
  return sign * Math.round((Math.abs(netCents) * Math.round(ratePercent * 100)) / 10000);
}

/** Welche Pflichtangaben fehlen für eine E-Rechnung? Leer = vollständig. */
export function missingFields(model: Pick<InvoiceModel, "seller" | "buyer" | "payment" | "grossCents">) {
  const missing: string[] = [];
  const { seller, buyer, payment } = model;

  if (!seller.addressLine1) missing.push("Deine Straße (Einstellungen)");
  if (!seller.postalCode) missing.push("Deine PLZ (Einstellungen)");
  if (!seller.city) missing.push("Dein Ort (Einstellungen)");
  if (!countryCode(seller.country)) missing.push("Dein Land (Einstellungen, z.B. Deutschland)");
  if (!seller.taxId) missing.push("Steuernummer oder USt-IdNr. (Einstellungen)");
  if (model.grossCents > 0 && !payment.iban) missing.push("IBAN (Einstellungen)");

  if (!buyer.addressLine1) missing.push(`Straße von ${buyer.name} (Kunden)`);
  if (!buyer.postalCode) missing.push(`PLZ von ${buyer.name} (Kunden)`);
  if (!buyer.city) missing.push(`Ort von ${buyer.name} (Kunden)`);
  if (!countryCode(buyer.country)) missing.push(`Land von ${buyer.name} (Kunden)`);

  return missing;
}

function tradeParty(party: Party): TradePartyInput {
  const taxId = party.taxId?.replace(/\s/g, "").toUpperCase() ?? "";
  // USt-IdNr. beginnt mit dem Länderkürzel, alles andere ist eine Steuernummer
  const isVatId = /^(DE\d{9}|ATU\d{8}|CHE\d{9}(MWST)?|[A-Z]{2}[0-9A-Z]{8,12})$/.test(taxId);

  return {
    name: party.name,
    address: {
      line1: party.addressLine1!,
      line2: party.addressLine2 || undefined,
      postalCode: party.postalCode!,
      city: party.city!,
      country: countryCode(party.country)!,
    },
    electronicAddress: party.email ? { value: party.email, schemeID: "EM" } : undefined,
    taxRegistrations: party.taxId
      ? [{ id: isVatId ? taxId : party.taxId, schemeId: isVatId ? "VA" : "FC" }]
      : undefined,
  };
}

export function toFacturXInput(model: InvoiceModel): FacturXInvoiceInput {
  const small = model.taxMode === "KLEINUNTERNEHMER";
  const rate = small ? 0 : model.vatRatePercent;
  const category = small
    ? VatCategoryCode.EXEMPT
    : rate === 0
      ? VatCategoryCode.ZERO_RATED
      : VatCategoryCode.STANDARD_RATE;
  const euro = (c: number) => c / 100;

  const lineTotalCents = model.lines.reduce((sum, l) => sum + lineCents(l), 0);

  const allowance = (amountCents: number, reason: string, isCharge = false) => ({
    isCharge,
    amount: euro(amountCents),
    reason,
    vatCategoryCode: category,
    vatRatePercent: rate,
  });
  const allowancesCharges = [
    ...(model.discountCents !== 0 ? [allowance(model.discountCents, "Rabatt")] : []),
    ...(model.voucherCents !== 0 ? [allowance(model.voucherCents, "Gutschein")] : []),
    ...(model.shippingCents !== 0 ? [allowance(model.shippingCents, "Versandkosten", true)] : []),
  ];

  const seller = tradeParty(model.seller);
  // BR-CO-26: ohne USt-IdNr. braucht der Verkäufer eine eigene Kennung
  if (seller.taxRegistrations?.[0]?.schemeId === "FC") seller.id = seller.taxRegistrations[0].id;
  seller.contact = {
    name: model.seller.name,
    email: model.seller.email ?? undefined,
    phone: model.seller.phone ?? undefined,
  };

  const needsPayment = model.grossCents > 0 && model.payment.iban;

  return {
    document: {
      id: model.number,
      issueDate: model.issueDate,
      typeCode: model.correctionOf
        ? DocumentTypeCode.CORRECTED_INVOICE
        : DocumentTypeCode.COMMERCIAL_INVOICE,
      notes: small ? [{ content: KLEINUNTERNEHMER_HINWEIS }] : undefined,
    },
    seller,
    buyer: {
      ...tradeParty(model.buyer),
      id: model.buyer.customerNumber
        ? String(model.buyer.customerNumber).padStart(4, "0")
        : undefined,
    },
    lines: model.lines.map((line, i) => ({
      id: String(i + 1),
      name: line.name,
      description:
        [
          line.description || [line.material, line.color].filter(Boolean).join(", "),
          // eine eigene Einheit steht sonst nur im PDF
          customUnit(line.unit) && `Einheit: ${customUnit(line.unit)}`,
        ]
          .filter(Boolean)
          .join(" · ") || undefined,
      quantity: line.quantity,
      unitCode: unitCode(line.unit),
      unitPrice: euro(line.unitPriceCents),
      lineTotal: euro(lineCents(line)),
      vatCategoryCode: category,
      vatRatePercent: rate,
    })),
    allowancesCharges: allowancesCharges.length ? allowancesCharges : undefined,
    delivery: { date: model.serviceDate ?? model.issueDate },
    payment: needsPayment
      ? {
          meansCode: "58", // SEPA-Überweisung
          iban: model.payment.iban!,
          bic: model.payment.bic ?? undefined,
          accountName: model.payment.accountName ?? model.seller.name,
          paymentReference: model.number,
          dueDate: model.dueDate ?? undefined,
        }
      : undefined,
    totals: {
      lineTotal: euro(lineTotalCents),
      allowanceTotal: euro(model.discountCents + model.voucherCents),
      chargeTotal: euro(model.shippingCents),
      taxBasisTotal: euro(model.netCents),
      taxTotal: euro(model.vatCents),
      grandTotal: euro(model.grossCents),
      duePayableAmount: euro(model.grossCents),
      currency: "EUR",
    },
    vatBreakdown: [
      {
        categoryCode: category,
        ratePercent: rate,
        taxableAmount: euro(model.netCents),
        taxAmount: euro(model.vatCents),
        exemptionReason: small ? KLEINUNTERNEHMER_HINWEIS : undefined,
      },
    ],
    references: model.correctionOf
      ? [
          {
            type: "preceding",
            id: model.correctionOf.number,
            issueDate: model.correctionOf.issueDate,
          },
        ]
      : undefined,
  };
}
