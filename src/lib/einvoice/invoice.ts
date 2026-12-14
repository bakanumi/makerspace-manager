import { prisma } from "@/lib/prisma";
import { isoDay as isoDate } from "@/lib/dates";
import type { InvoiceModel } from "./model";
import { cents, lineCents, missingFields, vatCentsFor } from "./model";
import { buildZugferd, type PdfLook } from "./pdf";
import { issuerFor } from "@/lib/invoice-issuer";

function addDays(isoDay: string, days: number) {
  const date = new Date(`${isoDay}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function loadInvoice(organizationId: string, id: string) {
  return prisma.invoice.findUnique({
    where: { id, organizationId },
    include: {
      organization: true,
      sender: true,
      customer: true,
      items: { orderBy: { position: "asc" } },
      correctsInvoice: { include: { document: { select: { data: true } } } },
      order: {
        include: {
          customer: true,
          items: {
            include: {
              product: {
                include: { calculation: { include: { materialLines: { include: { material: true } } } } },
              },
              calculation: { include: { materialLines: { include: { material: true } } } },
              material: true,
            },
          },
        },
      },
    },
  });
}

type LoadedInvoice = NonNullable<Awaited<ReturnType<typeof loadInvoice>>>;

export function lookFor({ organization: org, sender }: LoadedInvoice): PdfLook {
  return {
    pdfTemplate: org.pdfTemplate,
    logoUrl: sender ? sender.logoUrl : org.logoUrl,
    footerText: sender ? sender.invoiceFooterText : org.invoiceFooterText,
    showPhone: sender ? true : org.invoiceShowPhone,
    showEmail: sender ? true : org.invoiceShowEmail,
  };
}

/**
 * Baut die Rechnungsangaben. `consistent` ist false, wenn die Positionen der
 * Bestellung nicht mehr zum gebuchten Rechnungsbetrag passen.
 */
function buildModel(invoice: LoadedInvoice): { model: InvoiceModel; consistent: boolean } {
  const { organization: org, order } = invoice;
  const issuer = issuerFor(org, invoice.sender);
  // frei erfasste Rechnungen haben einen eigenen Kunden, sonst den der Bestellung
  const customer = (invoice.customer ?? order?.customer)!;
  const issueDate = isoDate(invoice.issuedAt);
  const netCents = cents(Number(invoice.totalNet));
  const storedGrossCents = cents(Number(invoice.totalGross));
  const vatRatePercent = Number(invoice.vatRatePercent);
  const vatCents =
    invoice.taxMode === "REGELBESTEUERUNG" ? vatCentsFor(netCents, vatRatePercent) : 0;

  const head = {
    number: invoice.number,
    issueDate,
    serviceDate: invoice.serviceDate ? isoDate(invoice.serviceDate) : issueDate,
    taxMode: invoice.taxMode,
    vatRatePercent,
    netCents,
    vatCents,
    grossCents: netCents + vatCents,
    payment: { iban: issuer.iban, bic: issuer.bic, accountName: issuer.bankAccountName },
  };
  // Rundung früherer Rechnungen darf höchstens um 1 Cent abweichen
  const grossMatches = Math.abs(head.grossCents - storedGrossCents) <= 1;

  const parties = {
    seller: {
      name: issuer.name,
      addressLine1: issuer.addressLine1,
      addressLine2: issuer.addressLine2,
      postalCode: issuer.postalCode,
      city: issuer.city,
      country: issuer.country,
      email: issuer.email,
      phone: issuer.phone,
      taxId: issuer.taxId,
    },
    buyer: {
      name: customer.name,
      addressLine1: customer.addressLine1,
      addressLine2: customer.addressLine2,
      postalCode: customer.postalCode,
      city: customer.city,
      country: customer.country,
      email: customer.email,
      phone: customer.phone,
      taxId: null,
      customerNumber: customer.customerNumber,
    },
  };

  if (invoice.correctsInvoice) {
    const original = invoice.correctsInvoice;
    const correctionOf = { number: original.number, issueDate: isoDate(original.issuedAt) };
    const stored = original.document?.data as InvoiceModel | undefined;

    if (stored) {
      // Stornierung = exakt die ursprüngliche Rechnung mit umgekehrtem Vorzeichen
      return {
        model: {
          ...stored,
          number: invoice.number,
          issueDate,
          dueDate: null,
          correctionOf,
          lines: stored.lines.map((l) => ({ ...l, quantity: -l.quantity })),
          discountCents: -stored.discountCents,
          voucherCents: -stored.voucherCents,
          shippingCents: -stored.shippingCents,
          netCents: -stored.netCents,
          vatCents: -stored.vatCents,
          grossCents: -stored.grossCents,
        },
        consistent: Math.abs(-stored.grossCents - storedGrossCents) <= 1,
      };
    }

    // Altrechnung ohne gespeicherte Daten: eine Sammelposition über den Nettobetrag
    return {
      model: {
        ...head,
        ...parties,
        dueDate: null,
        correctionOf,
        lines: [
          {
            name: `Storno der Rechnung ${original.number}`,
            quantity: -1,
            unitPriceCents: -netCents,
            material: null,
            color: null,
          },
        ],
        discountCents: 0,
        voucherCents: 0,
        shippingCents: 0,
      },
      consistent: grossMatches && netCents <= 0,
    };
  }

  if (!order) {
    const lines = invoice.items.map((item) => ({
      name: item.name,
      description: item.description,
      quantity: Number(item.quantity),
      unit: item.unit,
      unitPriceCents: cents(Number(item.unitPrice)),
      material: null,
      color: null,
    }));
    return {
      model: {
        ...head,
        ...parties,
        dueDate: addDays(issueDate, org.paymentTermDays),
        correctionOf: null,
        lines,
        discountCents: cents(Number(invoice.discountAmount)),
        voucherCents: 0,
        shippingCents: 0,
      },
      consistent:
        grossMatches &&
        lines.reduce((sum, l) => sum + lineCents(l), 0) - cents(Number(invoice.discountAmount)) ===
          netCents,
    };
  }

  const lines = order.items.map((item) => {
    const material =
      item.material ??
      item.calculation?.materialLines[0]?.material ??
      item.product?.calculation?.materialLines[0]?.material ??
      null;
    return {
      name: item.product?.name ?? item.description ?? item.calculation?.name ?? "Position",
      quantity: item.quantity,
      unitPriceCents: cents(Number(item.unitPrice)),
      material: material?.type ?? null,
      color: material?.color ?? null,
    };
  });
  const itemsCents = lines.reduce((sum, l) => sum + lineCents(l), 0);
  const discountCents = Math.min(cents(Number(invoice.discountAmount)), itemsCents);
  const voucherCents = cents(Number(invoice.voucherAmount));
  const shippingCents = cents(Number(invoice.shippingCost));

  return {
    model: {
      ...head,
      ...parties,
      dueDate: addDays(issueDate, org.paymentTermDays),
      correctionOf: null,
      lines,
      discountCents,
      voucherCents,
      shippingCents,
    },
    consistent:
      grossMatches && itemsCents - discountCents + shippingCents - voucherCents === netCents,
  };
}

export type EInvoiceResult =
  | { ok: true; number: string; pdf: Uint8Array; xml: string }
  | { ok: false; number: string; reason: string; model: InvoiceModel; look: PdfLook };

/**
 * Liefert die gespeicherte E-Rechnung oder erzeugt und speichert sie. Fehlen
 * Angaben, gibt es den Grund und die Daten für ein einfaches PDF zurück.
 */
export async function getEInvoice(
  organizationId: string,
  invoiceId: string
): Promise<EInvoiceResult | null> {
  const invoice = await loadInvoice(organizationId, invoiceId);
  if (!invoice) return null;

  const existing = await prisma.invoiceDocument.findUnique({ where: { invoiceId } });
  if (existing) {
    return { ok: true, number: invoice.number, pdf: existing.pdf, xml: existing.xml };
  }

  const { model, consistent } = buildModel(invoice);
  const look = lookFor(invoice);
  const fail = (reason: string) => ({
    ok: false as const,
    number: invoice.number,
    reason,
    model,
    look,
  });

  const missing = missingFields(model);
  if (missing.length > 0) return fail(`Es fehlen: ${missing.join(", ")}`);
  if (!consistent) {
    return fail(
      "Die Bestellung wurde nach der Rechnungsstellung geändert. Nutze „Rechnung aktualisieren“."
    );
  }

  const { pdf, xml } = await buildZugferd(model, look);
  const saved = await prisma.invoiceDocument.upsert({
    where: { invoiceId },
    create: { invoiceId, data: model, pdf: new Uint8Array(pdf), xml },
    update: {}, // eine einmal gespeicherte E-Rechnung bleibt unverändert
  });
  return { ok: true, number: invoice.number, pdf: saved.pdf, xml: saved.xml };
}

/**
 * Speichert die E-Rechnung direkt beim Ausstellen, damit spätere Änderungen an
 * Bestellung oder Stammdaten sie nicht mehr verändern. Fehlende Angaben sind hier
 * kein Fehler, die Rechnung selbst ist bereits ausgestellt.
 */
export async function archiveEInvoices(organizationId: string, invoiceIds: string[]) {
  for (const id of invoiceIds) {
    try {
      await getEInvoice(organizationId, id);
    } catch (error) {
      console.error(`[e-rechnung] Rechnung ${id} konnte nicht erzeugt werden:`, error);
    }
  }
}
