import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { SettingsForm } from "./settings-form";
import { SecuritySettings } from "./security-settings";
import { SenderForm } from "./sender-form";

export default async function EinstellungenPage() {
  const session = await requireSession();
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: session.user.organizationId },
  });
  const sender = await prisma.senderProfile.findUnique({
    where: { organizationId: org.id },
  });
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: session.user.id },
    select: { totpEnabledAt: true, recoveryCodes: true },
  });

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Einstellungen</h1>
        <p className="text-muted-foreground text-sm">
          Firmendaten, Steuer-Einstellungen und Standardwerte für den Kalkulator
        </p>
      </div>
      <SettingsForm
        org={{
          name: org.name,
          addressLine1: org.addressLine1 ?? "",
          addressLine2: org.addressLine2 ?? "",
          postalCode: org.postalCode ?? "",
          city: org.city ?? "",
          country: org.country,
          email: org.email ?? "",
          phone: org.phone ?? "",
          taxId: org.taxId ?? "",
          iban: org.iban ?? "",
          bic: org.bic ?? "",
          bankAccountName: org.bankAccountName ?? "",
          paymentTermDays: org.paymentTermDays,
          taxMode: org.taxMode,
          vatRatePercent: Number(org.vatRatePercent),
          electricityPricePerKwh: Number(org.electricityPricePerKwh),
          defaultHourlyRate: Number(org.defaultHourlyRate),
          defaultMarginPercent: Number(org.defaultMarginPercent),
          invoiceNumberPrefix: org.invoiceNumberPrefix,
          invoiceCounter: org.invoiceCounter,
          offerNumberPrefix: org.offerNumberPrefix,
          offerCounter: org.offerCounter,
          themeColor: org.themeColor,
          themeMode: org.themeMode,
          pdfTemplate: org.pdfTemplate,
          logoUrl: org.logoUrl ?? "",
          invoiceShowPhone: org.invoiceShowPhone,
          invoiceShowEmail: org.invoiceShowEmail,
          invoiceFooterText: org.invoiceFooterText ?? "",
        }}
      />
      <SenderForm sender={sender} />
      <SecuritySettings
        mfaEnabled={!!user.totpEnabledAt}
        recoveryCodesLeft={user.recoveryCodes.length}
      />
    </div>
  );
}
