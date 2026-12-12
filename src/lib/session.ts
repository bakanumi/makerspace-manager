import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export const requireSession = cache(async () => {
  const session = await auth();
  if (!session?.user) {
    throw new Error("Nicht angemeldet");
  }
  // Nach einer Passwortänderung sind ältere Sitzungen ungültig
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { sessionVersion: true },
  });
  if (!user || user.sessionVersion !== session.user.sessionVersion) {
    redirect("/login");
  }
  return session;
});

export async function requireOrgId() {
  const session = await requireSession();
  return session.user.organizationId;
}
