import type { NextAuthConfig } from "next-auth";

// /api/inventory-sync prüft selbst per Bearer-Token (Inventur-App)
const PUBLIC_PATHS = ["/login", "/setup", "/register", "/uploads", "/api/inventory-sync"];

export const authConfig = {
  trustHost: true,
  pages: { signIn: "/login" },
  providers: [],
  callbacks: {
    authorized: ({ auth, request }) => {
      const isPublic = PUBLIC_PATHS.some((path) =>
        request.nextUrl.pathname.startsWith(path)
      );
      if (isPublic) return true;
      return !!auth;
    },
    jwt: ({ token, user }) => {
      if (user) {
        token.organizationId = (user as { organizationId: string }).organizationId;
        token.sessionVersion = (user as { sessionVersion?: number }).sessionVersion ?? 0;
      }
      return token;
    },
    session: ({ session, token }) => {
      if (session.user) {
        session.user.id = token.sub as string;
        session.user.organizationId = token.organizationId as string;
        session.user.sessionVersion = (token.sessionVersion as number | undefined) ?? 0;
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
