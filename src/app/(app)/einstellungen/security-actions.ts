"use server";

import bcrypt from "bcryptjs";
import QRCode from "qrcode";
import { z } from "zod";
import { signOut } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { checkSecondFactor } from "@/lib/second-factor";
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  otpauthUri,
  verifyTotp,
} from "@/lib/totp";

async function currentUser() {
  const session = await requireSession();
  return prisma.user.findUniqueOrThrow({ where: { id: session.user.id } });
}

const passwordSchema = z
  .object({
    current: z.string().min(1, "Aktuelles Passwort fehlt"),
    next: z
      .string()
      .min(8, "Das neue Passwort muss mindestens 8 Zeichen haben")
      // bcrypt wertet nur die ersten 72 Byte aus
      .refine((v) => Buffer.byteLength(v) <= 72, "Das neue Passwort ist zu lang"),
    repeat: z.string(),
  })
  .refine((v) => v.next === v.repeat, "Die beiden neuen Passwörter stimmen nicht überein");

export async function changePassword(formData: FormData): Promise<{ error?: string }> {
  const user = await currentUser();
  const parsed = passwordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe" };
  if (!(await bcrypt.compare(parsed.data.current, user.passwordHash))) {
    return { error: "Das aktuelle Passwort ist falsch" };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await bcrypt.hash(parsed.data.next, 12),
      sessionVersion: { increment: 1 },
    },
  });
  await signOut({ redirectTo: "/login?changed=1" });
  return {};
}

/** Schritt 1: neues Geheimnis erzeugen und als QR-Code anzeigen (noch nicht aktiv) */
export async function startMfaSetup(
  formData: FormData
): Promise<{ error?: string; qr?: string; secret?: string }> {
  const user = await currentUser();
  if (user.totpEnabledAt) return { error: "Ist bereits aktiviert" };
  const password = String(formData.get("password") ?? "");
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    return { error: "Das Passwort ist falsch" };
  }

  const secret = generateTotpSecret();
  await prisma.user.update({ where: { id: user.id }, data: { totpSecret: encryptSecret(secret) } });
  return { secret, qr: await QRCode.toDataURL(otpauthUri(secret, user.email), { margin: 2, width: 220 }) };
}

/** Schritt 2: erst wenn die App einen gültigen Code liefert, wird aktiviert */
export async function confirmMfaSetup(
  formData: FormData
): Promise<{ error?: string; recoveryCodes?: string[] }> {
  const user = await currentUser();
  if (user.totpEnabledAt || !user.totpSecret) return { error: "Bitte die Einrichtung neu starten" };

  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  const step = verifyTotp(decryptSecret(user.totpSecret), code, null);
  if (step === null) {
    return { error: "Der Code ist falsch. Prüfe, ob die Uhrzeit am Handy stimmt." };
  }

  const recoveryCodes = generateRecoveryCodes();
  await prisma.user.update({
    where: { id: user.id },
    data: {
      totpEnabledAt: new Date(),
      totpLastStep: step,
      totpFailures: 0,
      totpLockedUntil: null,
      recoveryCodes: recoveryCodes.map(hashRecoveryCode),
    },
  });
  return { recoveryCodes };
}

export async function disableMfa(formData: FormData): Promise<{ error?: string; success?: boolean }> {
  const user = await currentUser();
  if (!user.totpEnabledAt) return { success: true };
  const password = String(formData.get("password") ?? "");
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    return { error: "Das Passwort ist falsch" };
  }
  const result = await checkSecondFactor(user, String(formData.get("code") ?? ""));
  if (result === "locked") return { error: "Zu viele Fehlversuche. Bitte warte 15 Minuten." };
  if (result !== "ok") return { error: "Der Code ist falsch" };

  await prisma.user.update({
    where: { id: user.id },
    data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: [] },
  });
  return { success: true };
}
