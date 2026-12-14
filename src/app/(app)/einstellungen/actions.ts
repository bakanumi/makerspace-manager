"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireOrgId } from "@/lib/session";
import { decimalNumber } from "@/lib/zod-decimal";

const emptyToNull = (v: unknown) => (v === "" ? null : v);
const optionalText = () => z.preprocess(emptyToNull, z.string().nullable());

/** Prüfziffer nach ISO 13616 (Modulo 97) */
function isValidIban(iban: string) {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let remainder = 0;
  for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  return remainder === 1;
}

const ibanField = () =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/\s/g, "").toUpperCase() || null : v),
    z.string().refine(isValidIban, "Die IBAN ist ungültig").nullable()
  );
const bicField = () =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/\s/g, "").toUpperCase() || null : v),
    z.string().regex(/^[A-Z0-9]{8}([A-Z0-9]{3})?$/, "Die BIC ist ungültig").nullable()
  );
const samePrefix = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();

const settingsSchema = z.object({
  name: z.string().min(2, "Firmenname ist zu kurz"),
  addressLine1: optionalText(),
  addressLine2: optionalText(),
  postalCode: optionalText(),
  city: optionalText(),
  country: z.string().min(1),
  email: z.preprocess(emptyToNull, z.string().email("Ungültige E-Mail").nullable()),
  phone: optionalText(),
  taxId: optionalText(),
  iban: ibanField(),
  bic: bicField(),
  bankAccountName: optionalText(),
  paymentTermDays: z.coerce.number().int().min(0).max(365),
  taxMode: z.enum(["KLEINUNTERNEHMER", "REGELBESTEUERUNG"]),
  vatRatePercent: decimalNumber.pipe(z.number().min(0).max(100)),
  electricityPricePerKwh: decimalNumber.pipe(z.number().min(0)),
  defaultHourlyRate: decimalNumber.pipe(z.number().min(0)),
  defaultMarginPercent: decimalNumber.pipe(z.number().min(0)),
  invoiceNumberPrefix: z.string().min(1),
  offerNumberPrefix: z.string().min(1),
  themeColor: z.enum(["blue", "green", "violet", "amber", "neutral"]),
  themeMode: z.enum(["LIGHT", "DARK", "SYSTEM"]),
  pdfTemplate: z.enum(["STANDARD", "MODERN"]),
  logoUrl: z.preprocess(emptyToNull, z.string().url().nullable()),
  invoiceShowPhone: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
  invoiceShowEmail: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
  invoiceFooterText: optionalText(),
});

export type SettingsState = { error?: string; success?: boolean };

export async function updateSettings(
  _prevState: SettingsState,
  formData: FormData
): Promise<SettingsState> {
  const organizationId = await requireOrgId();

  const parsed = settingsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe" };
  }

  const sender = await prisma.senderProfile.findUnique({ where: { organizationId } });
  if (sender && samePrefix(sender.invoiceNumberPrefix, parsed.data.invoiceNumberPrefix)) {
    return { error: `Das Rechnungs-Präfix ${sender.invoiceNumberPrefix} nutzt schon „${sender.name}“` };
  }

  await prisma.organization.update({
    where: { id: organizationId },
    data: parsed.data,
  });

  revalidatePath("/einstellungen");
  return { success: true };
}

const senderSchema = z
  .object({
    name: z.string().trim().min(2, "Name ist zu kurz"),
    addressLine1: optionalText(),
    addressLine2: optionalText(),
    postalCode: optionalText(),
    city: optionalText(),
    email: z.preprocess(emptyToNull, z.string().email("Ungültige E-Mail").nullable()),
    phone: optionalText(),
    taxId: optionalText(),
    iban: ibanField(),
    bic: bicField(),
    bankAccountName: optionalText(),
    logoUrl: z.preprocess(emptyToNull, z.string().url().nullable()),
    invoiceFooterText: optionalText(),
    invoiceNumberPrefix: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9-]{1,10}$/, "Präfix: bis zu 10 Buchstaben oder Ziffern"),
  })
  .refine((d) => !d.addressLine1 || (d.postalCode && d.city), "Zur Adresse fehlen PLZ oder Ort");

export async function saveSenderProfile(formData: FormData): Promise<SettingsState> {
  const organizationId = await requireOrgId();

  const parsed = senderSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe" };
  }

  const org = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
  if (samePrefix(org.invoiceNumberPrefix, parsed.data.invoiceNumberPrefix)) {
    return { error: "Bitte ein anderes Präfix als bei der Hauptfirma wählen" };
  }

  await prisma.senderProfile.upsert({
    where: { organizationId },
    create: { organizationId, ...parsed.data },
    update: parsed.data,
  });

  revalidatePath("/einstellungen");
  revalidatePath("/rechnungen");
  return { success: true };
}
