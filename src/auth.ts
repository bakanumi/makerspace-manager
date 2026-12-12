import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { checkSecondFactor } from "@/lib/second-factor";
import { authConfig } from "@/auth.config";

/** Passwort stimmt, es fehlt aber noch der Code bzw. er war falsch */
export class SecondFactorError extends CredentialsSignin {
  constructor(code: "mfa_required" | "mfa_invalid" | "mfa_locked") {
    super();
    this.code = code;
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  session: { strategy: "jwt" },
  providers: [
    Credentials({
      credentials: {
        email: { label: "E-Mail", type: "email" },
        password: { label: "Passwort", type: "password" },
        code: { label: "Code", type: "text" },
      },
      authorize: async (credentials) => {
        const email = credentials?.email as string | undefined;
        const password = credentials?.password as string | undefined;
        const code = credentials?.code as string | undefined;
        if (!email || !password) return null;

        const user = await prisma.user.findUnique({ where: { email } });
        if (!user) return null;

        const valid = await bcrypt.compare(password, user.passwordHash);
        if (!valid) return null;

        if (user.totpEnabledAt) {
          if (!code) throw new SecondFactorError("mfa_required");
          const result = await checkSecondFactor(user, code);
          if (result !== "ok") {
            throw new SecondFactorError(result === "locked" ? "mfa_locked" : "mfa_invalid");
          }
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name ?? undefined,
          organizationId: user.organizationId,
          sessionVersion: user.sessionVersion,
        };
      },
    }),
  ],
});
