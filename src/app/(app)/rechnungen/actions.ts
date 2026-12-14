"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireOrgId } from "@/lib/session";
import { dayToDate, isValidDay } from "@/lib/dates";
import { archiveEInvoices } from "@/lib/einvoice/invoice";
import { cents, vatCentsFor } from "@/lib/einvoice/model";
import { isLatestNumber } from "@/lib/invoice-number";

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

export async function createCorrectionInvoice(originalInvoiceId: string): Promise<InvoiceState> {
  const organizationId = await requireOrgId();

  try {
    const invoice = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId } });
      const original = await tx.invoice.findUniqueOrThrow({
        where: { id: originalInvoiceId, organizationId },
        include: { correction: true },
      });

      if (original.correction) {
        throw new Error("Für diese Rechnung existiert bereits eine Korrekturrechnung");
      }

      const nextCounter = org.invoiceCounter + 1;
      const number = `${org.invoiceNumberPrefix}-${String(nextCounter).padStart(4, "0")}`;

      await tx.organization.update({
        where: { id: organizationId },
        data: { invoiceCounter: nextCounter },
      });

      return tx.invoice.create({
        data: {
          organizationId,
          orderId: original.orderId,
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
      });
      if (!isLatestNumber(invoice.number, org.invoiceCounter)) {
        throw new Error("Nur die neueste Rechnung kann gelöscht werden");
      }

      // bedingt: falls gleichzeitig eine neue Rechnung entstand, wird abgebrochen
      const released = await tx.organization.updateMany({
        where: { id: organizationId, invoiceCounter: org.invoiceCounter },
        data: { invoiceCounter: org.invoiceCounter - 1 },
      });
      if (released.count !== 1) throw new Error("Bitte versuche es noch einmal");

      // die gespeicherte E-Rechnung wird mitgelöscht (Cascade)
      await tx.invoice.delete({ where: { id: invoiceId } });
    });

    revalidatePath("/rechnungen");
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Fehler beim Löschen" };
  }
}
