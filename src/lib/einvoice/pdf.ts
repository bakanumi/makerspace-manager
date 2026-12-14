import { renderToBuffer } from "@react-pdf/renderer";
import { embedFacturX, Flavor, Profile } from "@stackforge-eu/factur-x";
import { InvoicePdf, type DocumentPdfProps } from "@/lib/invoice-pdf";
import { formatDate } from "@/lib/format";
import { lineCents, toFacturXInput, type InvoiceModel } from "./model";
import { unitShort } from "@/lib/units";
import { srgbIccProfile } from "./srgb-icc";

/** Darstellung, die nur das sichtbare PDF betrifft */
export type PdfLook = {
  pdfTemplate: DocumentPdfProps["pdfTemplate"];
  logoUrl: string | null;
  footerText: string | null;
  showPhone: boolean;
  showEmail: boolean;
};

export async function renderInvoicePdf(model: InvoiceModel, look: PdfLook): Promise<Buffer> {
  const euro = (c: number) => c / 100;
  const { seller, buyer, payment } = model;

  return renderToBuffer(
    InvoicePdf({
      kind: model.correctionOf ? "Korrekturrechnung" : "Rechnung",
      documentNumber: model.number,
      issuedAt: formatDate(model.issueDate),
      serviceDate: formatDate(model.serviceDate ?? model.issueDate),
      reference: model.correctionOf
        ? `Zu Rechnung ${model.correctionOf.number} vom ${formatDate(model.correctionOf.issueDate)}`
        : undefined,
      payment:
        model.grossCents > 0 && payment.iban
          ? {
              iban: payment.iban,
              bic: payment.bic,
              accountName: payment.accountName ?? seller.name,
              dueDate: model.dueDate ? formatDate(model.dueDate) : null,
            }
          : undefined,
      taxMode: model.taxMode,
      vatRatePercent: model.vatRatePercent,
      itemsSubtotal: euro(model.lines.reduce((s, l) => s + lineCents(l), 0)),
      discountAmount: euro(model.discountCents),
      voucherAmount: euro(model.voucherCents),
      shippingCost: euro(model.shippingCents),
      totalNet: euro(model.netCents),
      totalGross: euro(model.grossCents),
      pdfTemplate: look.pdfTemplate,
      organization: {
        name: seller.name,
        addressLine1: seller.addressLine1,
        postalCode: seller.postalCode,
        city: seller.city,
        country: seller.country,
        email: seller.email,
        phone: seller.phone,
        taxId: seller.taxId,
        logoUrl: look.logoUrl,
        footerText: look.footerText,
        showPhone: look.showPhone,
        showEmail: look.showEmail,
      },
      customer: {
        name: buyer.name,
        addressLine1: buyer.addressLine1,
        postalCode: buyer.postalCode,
        city: buyer.city,
        country: buyer.country,
        customerNumber: buyer.customerNumber,
      },
      items: model.lines.map((l) => ({
        name: l.name,
        quantity: l.quantity,
        unit: l.unit && l.unit !== "C62" ? unitShort(l.unit, l.quantity) : undefined,
        description: l.description ?? undefined,
        unitPrice: euro(l.unitPriceCents),
        total: euro(lineCents(l)),
        color: l.color,
        material: l.material,
      })),
    })
  );
}

/** ZUGFeRD: PDF/A-3 mit eingebettetem XML im Profil EN 16931 */
export async function buildZugferd(model: InvoiceModel, look: PdfLook) {
  const result = await embedFacturX({
    pdf: await renderInvoicePdf(model, look),
    input: toFacturXInput(model),
    profile: Profile.EN16931,
    flavor: Flavor.ZUGFERD,
    validateBeforeEmbed: true,
    validateXsd: true,
    rgbIccProfile: srgbIccProfile(),
    unembeddedFonts: "throw",
    meta: {
      title: `Rechnung ${model.number}`,
      author: model.seller.name,
      subject: `Rechnung ${model.number} an ${model.buyer.name}`,
      creator: "Business Manager",
    },
  });
  return { pdf: result.pdf, xml: result.xml };
}
