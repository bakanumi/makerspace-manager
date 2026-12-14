import path from "path";
import { Document, Page, Text, View, StyleSheet, Image, Font } from "@react-pdf/renderer";
import { isHexColor } from "@/lib/color-names";

// Eingebettete Schrift: PDF/A (ZUGFeRD) erlaubt die PDF-Standardschriften nicht.
const fontDir = path.join(process.cwd(), "node_modules", "dejavu-fonts-ttf", "ttf");
Font.register({
  family: "DejaVu",
  fonts: [
    { src: path.join(fontDir, "DejaVuSans.ttf") },
    { src: path.join(fontDir, "DejaVuSans-Bold.ttf"), fontWeight: 700 },
  ],
});
Font.registerHyphenationCallback((word) => [word]);

const accentByTemplate = {
  STANDARD: "#1a1a1a",
  MODERN: "#2563eb",
};

const fmt = (n: number) =>
  new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(n);

export type DocumentPdfProps = {
  kind: "Rechnung" | "Korrekturrechnung" | "Angebot";
  /** z.B. "Zu Rechnung RE-0001 vom 01.02.2026" */
  reference?: string;
  serviceDate?: string;
  payment?: { iban: string; bic: string | null; accountName: string; dueDate: string | null };
  documentNumber: string;
  issuedAt: string;
  validUntil?: string;
  taxMode: "KLEINUNTERNEHMER" | "REGELBESTEUERUNG";
  vatRatePercent: number;
  itemsSubtotal: number;
  discountAmount: number;
  voucherAmount: number;
  shippingCost: number;
  totalNet: number;
  totalGross: number;
  pdfTemplate: "STANDARD" | "MODERN";
  organization: {
    name: string;
    addressLine1: string | null;
    postalCode: string | null;
    city: string | null;
    country: string;
    email: string | null;
    phone: string | null;
    taxId: string | null;
    logoUrl: string | null;
    footerText: string | null;
    showPhone: boolean;
    showEmail: boolean;
  };
  customer: {
    name: string;
    addressLine1: string | null;
    postalCode: string | null;
    city: string | null;
    country: string;
    customerNumber: number | null;
  };
  items: {
    name: string;
    quantity: number;
    unit?: string;
    description?: string;
    unitPrice: number;
    /** gerundeter Zeilenbetrag, sonst Menge × Einzelpreis */
    total?: number;
    color?: string | null;
    material?: string | null;
  }[];
};

export function InvoicePdf({
  kind,
  documentNumber,
  issuedAt,
  reference,
  serviceDate,
  payment,
  validUntil,
  taxMode,
  vatRatePercent,
  itemsSubtotal,
  discountAmount,
  voucherAmount,
  shippingCost,
  totalNet,
  totalGross,
  pdfTemplate,
  organization,
  customer,
  items,
}: DocumentPdfProps) {
  const vatAmount = totalGross - totalNet;
  const accent = accentByTemplate[pdfTemplate];
  // Material/Farbe nur, wenn die Rechnung aus der Werkstatt stammt
  const hasMaterial = items.some((i) => i.material || i.color);

  const styles = StyleSheet.create({
    // unten Platz freihalten, damit lange Rechnungen nicht in die Fußzeile laufen
    page: { padding: 40, paddingBottom: 130, fontSize: 9, fontFamily: "DejaVu", color: "#1a1a1a" },
    header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24 },
    logo: { width: 100, maxHeight: 60, objectFit: "contain" },
    title: { fontSize: 18, fontWeight: 700, marginBottom: 4, color: accent },
    metaRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
    addressBlock: { marginBottom: 6 },
    addressLabel: { fontSize: 8, color: "#888", marginBottom: 2, textTransform: "uppercase" },
    sellerBlock: { alignItems: "flex-end", marginBottom: 24 },
    sellerText: { fontSize: 9, color: "#555", textAlign: "right" },
    table: { marginTop: 36 },
    tableHeader: {
      flexDirection: "row",
      borderBottom: `1pt solid ${accent}`,
      paddingBottom: 4,
      marginBottom: 4,
      fontWeight: 700,
    },
    tableRow: {
      flexDirection: "row",
      paddingVertical: 3,
      borderBottom: "0.5pt solid #ddd",
    },
    colName: { flex: 2 },
    colMaterial: { flex: 1.3 },
    colColor: { flex: 0.7, flexDirection: "row", alignItems: "center", justifyContent: "center" },
    colorDot: { width: 8, height: 8, borderRadius: 4, border: "0.5pt solid #999" },
    colQty: { flex: 0.7, textAlign: "right" },
    colPrice: { flex: 1, textAlign: "right" },
    colTotal: { flex: 1, textAlign: "right" },
    totals: { marginTop: 16, alignItems: "flex-end" },
    totalRow: { flexDirection: "row", width: 220, justifyContent: "space-between", marginTop: 2 },
    totalRowBold: {
      flexDirection: "row",
      width: 220,
      justifyContent: "space-between",
      marginTop: 6,
      paddingTop: 6,
      borderTop: `1pt solid ${accent}`,
      fontWeight: 700,
    },
    footer: {
      position: "absolute",
      bottom: 40,
      left: 40,
      right: 40,
      fontSize: 8,
      color: "#666",
      borderTop: "0.5pt solid #ddd",
      paddingTop: 8,
    },
  });

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>
              {kind} {documentNumber}
            </Text>
            <View style={styles.metaRow}>
              <Text>Datum: {issuedAt}</Text>
            </View>
            {serviceDate && (
              <View style={styles.metaRow}>
                <Text>Leistungsdatum: {serviceDate}</Text>
              </View>
            )}
            {reference && (
              <View style={styles.metaRow}>
                <Text>{reference}</Text>
              </View>
            )}
            {validUntil && (
              <View style={styles.metaRow}>
                <Text>Gültig bis: {validUntil}</Text>
              </View>
            )}
          </View>
          {organization.logoUrl && (
            // eslint-disable-next-line jsx-a11y/alt-text
            <Image src={organization.logoUrl} style={styles.logo} />
          )}
        </View>

        <View style={styles.addressBlock}>
          <Text style={styles.addressLabel}>Rechnungsempfänger</Text>
          <Text>{customer.name}</Text>
          {customer.addressLine1 && <Text>{customer.addressLine1}</Text>}
          <Text>{[customer.postalCode, customer.city].filter(Boolean).join(" ")}</Text>
          <Text>{customer.country}</Text>
        </View>

        <View style={styles.sellerBlock}>
          <Text style={styles.sellerText}>{organization.name}</Text>
          {organization.addressLine1 && (
            <Text style={styles.sellerText}>{organization.addressLine1}</Text>
          )}
          <Text style={styles.sellerText}>
            {[organization.postalCode, organization.city].filter(Boolean).join(" ")}
          </Text>
          <Text style={styles.sellerText}>{organization.country}</Text>
          {organization.showEmail && organization.email && (
            <Text style={styles.sellerText}>{organization.email}</Text>
          )}
          {organization.showPhone && organization.phone && (
            <Text style={styles.sellerText}>{organization.phone}</Text>
          )}
          {organization.taxId && (
            <Text style={styles.sellerText}>USt-ID/Steuernr.: {organization.taxId}</Text>
          )}
          {customer.customerNumber && (
            <Text style={[styles.sellerText, { marginTop: 6 }]}>
              Ihre Kundennummer: {String(customer.customerNumber).padStart(4, "0")}
            </Text>
          )}
        </View>

        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={styles.colName}>{hasMaterial ? "Produkt" : "Leistung"}</Text>
            {hasMaterial && <Text style={styles.colMaterial}>Material</Text>}
            {hasMaterial && <Text style={styles.colColor}>Farbe</Text>}
            <Text style={styles.colQty}>Menge</Text>
            <Text style={styles.colPrice}>Einzelpreis</Text>
            <Text style={styles.colTotal}>Gesamt</Text>
          </View>
          {items.map((item, i) => (
            <View key={i} style={styles.tableRow}>
              <View style={[styles.colName, { paddingRight: 8 }]}>
                <Text>{item.name}</Text>
                {item.description && (
                  <Text style={{ fontSize: 8, color: "#666", marginTop: 1 }}>{item.description}</Text>
                )}
              </View>
              {hasMaterial && <Text style={styles.colMaterial}>{item.material || "–"}</Text>}
              {hasMaterial && (
                <View style={styles.colColor}>
                  {item.color && isHexColor(item.color) && (
                    <View style={[styles.colorDot, { backgroundColor: item.color }]} />
                  )}
                </View>
              )}
              <Text style={styles.colQty}>
                {new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 }).format(item.quantity)}
                {item.unit ? ` ${item.unit}` : ""}
              </Text>
              <Text style={styles.colPrice}>{fmt(item.unitPrice)}</Text>
              <Text style={styles.colTotal}>{fmt(item.total ?? item.unitPrice * item.quantity)}</Text>
            </View>
          ))}
        </View>

        <View style={styles.totals}>
          <View style={styles.totalRow}>
            <Text>Zwischensumme</Text>
            <Text>{fmt(itemsSubtotal)}</Text>
          </View>
          {discountAmount !== 0 && (
            <View style={styles.totalRow}>
              <Text>Rabatt</Text>
              <Text>{fmt(-discountAmount)}</Text>
            </View>
          )}
          {voucherAmount !== 0 && (
            <View style={styles.totalRow}>
              <Text>Gutschein eingelöst</Text>
              <Text>{fmt(-voucherAmount)}</Text>
            </View>
          )}
          {shippingCost !== 0 && (
            <View style={styles.totalRow}>
              <Text>Versand</Text>
              <Text>{fmt(shippingCost)}</Text>
            </View>
          )}
          {taxMode === "REGELBESTEUERUNG" && (
            <View style={styles.totalRow}>
              <Text>USt. ({vatRatePercent}%)</Text>
              <Text>{fmt(vatAmount)}</Text>
            </View>
          )}
          <View style={styles.totalRowBold}>
            <Text>Gesamtbetrag</Text>
            <Text>{fmt(totalGross)}</Text>
          </View>
        </View>

        {taxMode === "KLEINUNTERNEHMER" && (
          <Text style={{ marginTop: 44 }}>Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</Text>
        )}

        {payment && (
          // nach dem Kleinunternehmer-Hinweis genau eine Leerzeile
          <Text style={{ marginTop: taxMode === "KLEINUNTERNEHMER" ? 11 : 44 }}>
            Bitte überweisen Sie den Betrag{payment.dueDate ? ` bis zum ${payment.dueDate}` : ""} unter
            Angabe der Rechnungsnummer {documentNumber} auf das unten genannte Konto.
          </Text>
        )}

        {(payment || taxMode === "REGELBESTEUERUNG" || organization.footerText) && (
          <View style={styles.footer} fixed>
            {payment && (
              <View style={{ marginBottom: 6, color: "#1a1a1a" }}>
                <Text>Zahlungsempfänger: {payment.accountName}</Text>
                <Text>
                  IBAN: {payment.iban.replace(/(.{4})/g, "$1 ").trim()}
                  {payment.bic ? `   BIC: ${payment.bic}` : ""}
                </Text>
              </View>
            )}
            {taxMode === "REGELBESTEUERUNG" && <Text>Es gilt der jeweils angegebene Umsatzsteuersatz.</Text>}
            {organization.footerText && <Text style={{ marginTop: 4 }}>{organization.footerText}</Text>}
          </View>
        )}
      </Page>
    </Document>
  );
}
