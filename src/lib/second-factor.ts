import { prisma } from "@/lib/prisma";
import { decryptSecret, hashRecoveryCode, verifyTotp } from "@/lib/totp";

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

export type SecondFactorResult = "ok" | "invalid" | "locked";

type TotpUser = {
  id: string;
  totpSecret: string | null;
  totpLastStep: number | null;
  totpLockedUntil: Date | null;
  recoveryCodes: string[];
};

/**
 * Prüft einen Code der Authenticator-App oder einen Notfallcode. Jeder Code gilt
 * nur einmal, nach mehreren Fehlversuchen ist die Prüfung kurz gesperrt.
 */
export async function checkSecondFactor(user: TotpUser, input: string): Promise<SecondFactorResult> {
  if (user.totpLockedUntil && user.totpLockedUntil > new Date()) return "locked";
  const code = input.replace(/\s/g, "");

  const step = user.totpSecret
    ? verifyTotp(decryptSecret(user.totpSecret), code, user.totpLastStep)
    : null;
  if (step !== null) {
    // Bedingtes Update: derselbe Code kann nicht zweimal gleichzeitig durchgehen
    const used = await prisma.user.updateMany({
      where: { id: user.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] },
      data: { totpLastStep: step, totpFailures: 0, totpLockedUntil: null },
    });
    if (used.count === 1) return "ok";
  }

  const hash = hashRecoveryCode(code);
  if (user.recoveryCodes.includes(hash)) {
    const used = await prisma.user.updateMany({
      where: { id: user.id, recoveryCodes: { has: hash } },
      data: {
        recoveryCodes: user.recoveryCodes.filter((c) => c !== hash),
        totpFailures: 0,
        totpLockedUntil: null,
      },
    });
    if (used.count === 1) return "ok";
  }

  const { totpFailures } = await prisma.user.update({
    where: { id: user.id },
    data: { totpFailures: { increment: 1 } },
    select: { totpFailures: true },
  });
  if (totpFailures >= MAX_FAILURES) {
    await prisma.user.update({
      where: { id: user.id },
      data: { totpFailures: 0, totpLockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) },
    });
    return "locked";
  }
  return "invalid";
}
