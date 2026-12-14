import type { Prisma } from "@/generated/prisma/client";

/** Prüft einen Rabattcode und zählt die Einlösung mit */
export async function redeemCoupon(
  tx: Prisma.TransactionClient,
  organizationId: string,
  code: string
) {
  const coupon = await tx.coupon.findUnique({
    where: { organizationId_code: { organizationId, code: code.trim() } },
  });
  if (!coupon || !coupon.active) throw new Error("Rabattcode ungültig");
  const now = new Date();
  if (coupon.validFrom && now < coupon.validFrom) throw new Error("Rabattcode noch nicht gültig");
  if (coupon.validUntil && now > coupon.validUntil) throw new Error("Rabattcode abgelaufen");
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
    throw new Error("Rabattcode wurde bereits zu oft verwendet");
  }
  await tx.coupon.update({ where: { id: coupon.id }, data: { usedCount: { increment: 1 } } });
  return coupon;
}
