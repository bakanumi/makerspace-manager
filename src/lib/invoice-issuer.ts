import type { Organization, SenderProfile } from "@/generated/prisma/client";

/**
 * Absenderangaben einer Rechnung. Beim zweiten Firmennamen ersetzen dessen Angaben
 * die der Hauptfirma; leere Adresse, Steuernummer und Bank werden übernommen.
 * E-Mail und Telefon bleiben dann leer statt die der Hauptfirma zu zeigen.
 */
export function issuerFor(org: Organization, sender: SenderProfile | null) {
  if (!sender) return org;
  const address = sender.addressLine1 ? sender : org;
  const bank = sender.iban ? sender : org;
  return {
    name: sender.name,
    addressLine1: address.addressLine1,
    addressLine2: address.addressLine2,
    postalCode: address.postalCode,
    city: address.city,
    country: org.country,
    email: sender.email,
    phone: sender.phone,
    taxId: sender.taxId ?? org.taxId,
    iban: bank.iban,
    bic: bank.bic,
    // beim gemeinsamen Konto bleibt der Kontoinhaber der Hauptfirma
    bankAccountName:
      sender.bankAccountName ?? (sender.iban ? sender.name : (org.bankAccountName ?? org.name)),
  };
}
