"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { requireOrgId } from "@/lib/session";
import { dayToDate, isValidDay } from "@/lib/dates";
import { archiveEInvoices } from "@/lib/einvoice/invoice";
import { cents, lineCents, vatCentsFor } from "@/lib/einvoice/model";
import { isLatestNumber } from "@/lib/invoice-number";
import { redeemCoupon } from "@/lib/coupon";
import { discountCentsFor } from "@/lib/discount";

export type InvoiceState = { error?: string; success?: boolean; id?: string };

/** Bruttobetrag auf Cent gerundet, so wie er auch in der E-Rechnung steht */
function grossFor(totalNet: number, taxMode: string, vatRatePercent: number) {
  const net = cents(totalNet);
  const vat = taxMode === "REGELBESTEUERUNG" ? vatCentsFor(net, vatRatePercent) : 0;
  return (net + vat) / 100;
}

export async function createInvoiceForOrder(orderId: string, serviceDay: string): Promise<InvoiceState> {
  const organizationId = await requireOrgId();
  if (!isValidDay(serviceDay)) return { error: "Bitte ein gültiges Leistungsdatum wählen" };

  try {
    const invoice = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId } });
      const order = await tx.order.findUniqueOrThrow({
        where: { id: orderId, organizationId },
        include: { items: true, invoices: true, voucherRedemptions: true },
      });

      if (order.invoices.some((inv) => !inv.correctsInvoiceId)) {
        throw new Error("Für diese Bestellung existiert bereits eine Rechnung");
      }
      if (order.status === "STORNIERT") {
        throw new Error("Stornierte Bestellungen können nicht abgerechnet werden");
      }

      const itemsSubtotal = order.items.reduce(
        (sum, i) => sum + Number(i.unitPrice) * i.quantity,
        0
      );
      const discountAmount = Number(order.discountAmount);
      const shippingCost = Number(order.shippingCost);
      const voucherTotal = order.voucherRedemptions.reduce((sum, r) => sum + Number(r.amount), 0);
      const totalNet = Math.max(0, itemsSubtotal - discountAmount) + shippingCost - voucherTotal;
      const vatRate = Number(org.vatRatePercent);
      const totalGross = grossFor(totalNet, org.taxMode, vatRate);

      const nextCounter = org.invoiceCounter + 1;
      const number = `${org.invoiceNumberPrefix}-${String(nextCounter).padStart(4, "0")}`;

      await tx.organization.update({
        where: { id: organizationId },
        data: { invoiceCounter: nextCounter },
      });

      return tx.invoice.create({
        data: {
          organizationId,
          orderId,
          number,
          serviceDate: dayToDate(serviceDay),
          totalNet,
          totalGross,
          discountAmount,
          shippingCost,
          voucherAmount: voucherTotal,
          taxMode: org.taxMode,
          vatRatePercent: org.vatRatePercent,
        },
      });
    });

    await archiveEInvoices(organizationId, [invoice.id]);
    revalidatePath("/rechnungen");
    return { success: true, id: invoice.id };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Fehler beim Erstellen" };
  }
}

/** Vergibt die nächste Nummer im Kreis des Absenders (leer = Hauptfirma) */
async function takeInvoiceNumber(
  tx: Prisma.TransactionClient,
  organizationId: string,
  senderId: string | null
) {
  // erst hochzählen, dann lesen: so bekommt jede Rechnung sicher eine eigene Nummer
  const data = { invoiceCounter: { increment: 1 } };
  const series = senderId
    ? await tx.senderProfile.update({ where: { id: senderId, organizationId }, data })
    : await tx.organization.update({ where: { id: organizationId }, data });
  return `${series.invoiceNumberPrefix}-${String(series.invoiceCounter).padStart(4, "0")}`;
}

export async function createCorrectionInvoice(originalInvoiceId: string): Promise<InvoiceState> {
  const organizationId = await requireOrgId();

  try {
    const invoice = await prisma.$transaction(async (tx) => {
      const original = await tx.invoice.findUniqueOrThrow({
        where: { id: originalInvoiceId, organizationId },
        include: { correction: true },
      });

      if (original.correction) {
        throw new Error("Für diese Rechnung existiert bereits eine Korrekturrechnung");
      }

      const number = await takeInvoiceNumber(tx, organizationId, original.senderId);
      if (original.couponId) {
        await tx.coupon.update({
          where: { id: original.couponId },
          data: { usedCount: { decrement: 1 } },
        });
      }

      return tx.invoice.create({
        data: {
          organizationId,
          senderId: original.senderId,
          orderId: original.orderId,
          customerId: original.customerId,
          couponId: original.couponId,
          number,
          serviceDate: original.serviceDate ?? original.issuedAt,
          totalNet: original.totalNet.negated(),
          totalGross: original.totalGross.negated(),
          discountAmount: original.discountAmount,
          shippingCost: original.shippingCost,
          voucherAmount: original.voucherAmount,
          taxMode: original.taxMode,
          vatRatePercent: original.vatRatePercent,
          correctsInvoiceId: original.id,
        },
      });
    });

    await archiveEInvoices(organizationId, [invoice.id]);
    revalidatePath("/rechnungen");
    return { success: true, id: invoice.id };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Fehler beim Erstellen" };
  }
}

/**
 * Storniert die aktuell aktive Rechnung einer Bestellung (falls vorhanden) per
 * Korrekturrechnung und stellt sofort eine neue Rechnung mit den aktuellen
 * Bestelldaten aus. Für Bestellungen, die nach Rechnungsstellung bearbeitet wurden.
 */
export async function reissueInvoiceForOrder(orderId: string): Promise<InvoiceState> {
  const organizationId = await requireOrgId();

  try {
    const issued: string[] = [];
    const invoice = await prisma.$transaction(async (tx) => {
      let org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId } });
      const order = await tx.order.findUniqueOrThrow({
        where: { id: orderId, organizationId },
        include: { items: true, voucherRedemptions: true, invoices: true },
      });

      if (order.status === "STORNIERT") {
        throw new Error("Stornierte Bestellungen können nicht abgerechnet werden");
      }

      const activeInvoice = order.invoices.find(
        (inv) =>
          !inv.correctsInvoiceId &&
          !order.invoices.some((other) => other.correctsInvoiceId === inv.id)
      );

      const previousServiceDate = activeInvoice
        ? (activeInvoice.serviceDate ?? activeInvoice.issuedAt)
        : null;

      if (activeInvoice) {
        const correctionCounter = org.invoiceCounter + 1;
        const correctionNumber = `${org.invoiceNumberPrefix}-${String(correctionCounter).padStart(4, "0")}`;
        org = await tx.organization.update({
          where: { id: organizationId },
          data: { invoiceCounter: correctionCounter },
        });
        const correction = await tx.invoice.create({
          data: {
            organizationId,
            orderId,
            number: correctionNumber,
            serviceDate: activeInvoice.serviceDate ?? activeInvoice.issuedAt,
            totalNet: activeInvoice.totalNet.negated(),
            totalGross: activeInvoice.totalGross.negated(),
            discountAmount: activeInvoice.discountAmount,
            shippingCost: activeInvoice.shippingCost,
            voucherAmount: activeInvoice.voucherAmount,
            taxMode: activeInvoice.taxMode,
            vatRatePercent: activeInvoice.vatRatePercent,
            correctsInvoiceId: activeInvoice.id,
          },
        });
        issued.push(correction.id);
      }

      const itemsSubtotal = order.items.reduce(
        (sum, i) => sum + Number(i.unitPrice) * i.quantity,
        0
      );
      const discountAmount = Number(order.discountAmount);
      const shippingCost = Number(order.shippingCost);
      const voucherTotal = order.voucherRedemptions.reduce((sum, r) => sum + Number(r.amount), 0);
      const totalNet = Math.max(0, itemsSubtotal - discountAmount) + shippingCost - voucherTotal;
      const vatRate = Number(org.vatRatePercent);
      const totalGross = grossFor(totalNet, org.taxMode, vatRate);

      const nextCounter = org.invoiceCounter + 1;
      const number = `${org.invoiceNumberPrefix}-${String(nextCounter).padStart(4, "0")}`;
      await tx.organization.update({
        where: { id: organizationId },
        data: { invoiceCounter: nextCounter },
      });

      return tx.invoice.create({
        data: {
          organizationId,
          orderId,
          number,
          serviceDate: previousServiceDate,
          totalNet,
          totalGross,
          discountAmount,
          shippingCost,
          voucherAmount: voucherTotal,
          taxMode: org.taxMode,
          vatRatePercent: org.vatRatePercent,
        },
      });
    });

    await archiveEInvoices(organizationId, [...issued, invoice.id]);
    revalidatePath("/rechnungen");
    return { success: true, id: invoice.id };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Fehler beim Aktualisieren" };
  }
}

/**
 * Löscht die zuletzt ausgestellte Rechnung und gibt ihre Nummer wieder frei. Nur für
 * Rechnungen, die noch nicht verschickt wurden. Bei allen älteren würde eine Lücke
 * im Nummernkreis entstehen, dort bleibt nur die Stornorechnung.
 */
export async function deleteLatestInvoice(invoiceId: string): Promise<InvoiceState> {
  const organizationId = await requireOrgId();

  try {
    await prisma.$transaction(async (tx) => {
      const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId } });
      const invoice = await tx.invoice.findUniqueOrThrow({
        where: { id: invoiceId, organizationId },
        include: { sender: true },
      });
      // jeder Absender hat seinen eigenen Nummernkreis
      const counter = invoice.sender?.invoiceCounter ?? org.invoiceCounter;
      if (!isLatestNumber(invoice.number, counter)) {
        throw new Error("Nur die neueste Rechnung kann gelöscht werden");
      }

      // bedingt: falls gleichzeitig eine neue Rechnung entstand, wird abgebrochen
      const data = { invoiceCounter: counter - 1 };
      const released = invoice.senderId
        ? await tx.senderProfile.updateMany({
            where: { id: invoice.senderId, organizationId, invoiceCounter: counter },
            data,
          })
        : await tx.organization.updateMany({
            where: { id: organizationId, invoiceCounter: counter },
            data,
          });
      if (released.count !== 1) throw new Error("Bitte versuche es noch einmal");

      // Einlösung des Rabattcodes zurücknehmen (beim Storno: wieder anrechnen)
      if (invoice.couponId) {
        await tx.coupon.update({
          where: { id: invoice.couponId },
          data: { usedCount: { increment: invoice.correctsInvoiceId ? 1 : -1 } },
        });
      }

      // die gespeicherte E-Rechnung wird mitgelöscht (Cascade)
      await tx.invoice.delete({ where: { id: invoiceId } });
    });

    revalidatePath("/rechnungen");
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Fehler beim Löschen" };
  }
}

const manualInvoiceSchema = z.object({
  customerId: z.string().min(1, "Kunde fehlt"),
  senderId: z.string().nullable(),
  serviceDay: z.string().refine(isValidDay, "Bitte ein gültiges Leistungsdatum wählen"),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1, "Jede Position braucht eine Bezeichnung").max(200),
        description: z.string().trim().max(1000).optional(),
        quantity: z.number().min(0.001, "Die Menge muss größer als 0 sein").max(100000),
        unit: z.string().trim().min(1, "Bei einer Position fehlt die Einheit").max(20),
        unitPrice: z.number().min(0).max(1000000),
      })
    )
    .min(1, "Mindestens eine Position nötig")
    .max(100),
  discount: z
    .discriminatedUnion("type", [
      z.object({ type: z.literal("PERCENT"), value: z.number().min(0).max(100, "Höchstens 100 %") }),
      z.object({ type: z.literal("FIXED"), value: z.number().min(0).max(1000000) }),
      z.object({ type: z.literal("CODE"), code: z.string().min(1) }),
    ])
    .nullable(),
});

export type ManualInvoiceInput = z.input<typeof manualInvoiceSchema>;

/** Rechnung ohne Bestellung, z.B. für Dienstleistungen */
export async function createManualInvoice(input: ManualInvoiceInput): Promise<InvoiceState> {
  const organizationId = await requireOrgId();
  const parsed = manualInvoiceSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe" };
  }
  const data = parsed.data;

  const items = data.items.map((item, position) => ({
    position,
    name: item.name,
    description: item.description || null,
    quantity: Math.round(item.quantity * 1000) / 1000,
    unit: item.unit,
    unitPrice: cents(item.unitPrice) / 100,
  }));
  const subtotalCents = items.reduce(
    (sum, i) => sum + lineCents({ quantity: i.quantity, unitPriceCents: cents(i.unitPrice) }),
    0
  );

  try {
    const invoice = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findUnique({
        where: { id: data.customerId, organizationId },
      });
      if (!customer) throw new Error("Kunde nicht gefunden");

      let discountCents = 0;
      let couponId: string | null = null;
      if (data.discount?.type === "CODE") {
        const coupon = await redeemCoupon(tx, organizationId, data.discount.code);
        discountCents = discountCentsFor(coupon.type, Number(coupon.value), subtotalCents);
        couponId = coupon.id;
      } else if (data.discount) {
        discountCents = discountCentsFor(data.discount.type, data.discount.value, subtotalCents);
      }
      const netCents = subtotalCents - discountCents;
      // wirft, damit auch eine schon gezählte Code-Einlösung zurückgenommen wird
      if (netCents <= 0) throw new Error("Der Rechnungsbetrag muss größer als 0 sein");

      const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId } });
      const number = await takeInvoiceNumber(tx, organizationId, data.senderId);
      const totalNet = netCents / 100;

      return tx.invoice.create({
        data: {
          organizationId,
          customerId: customer.id,
          senderId: data.senderId,
          number,
          serviceDate: dayToDate(data.serviceDay),
          totalNet,
          totalGross: grossFor(totalNet, org.taxMode, Number(org.vatRatePercent)),
          discountAmount: discountCents / 100,
          couponId,
          taxMode: org.taxMode,
          vatRatePercent: org.vatRatePercent,
          items: { create: items },
        },
      });
    });

    await archiveEInvoices(organizationId, [invoice.id]);
    revalidatePath("/rechnungen");
    return { success: true, id: invoice.id };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Fehler beim Erstellen" };
  }
}
