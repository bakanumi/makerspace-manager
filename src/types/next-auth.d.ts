import { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      organizationId: string;
      sessionVersion: number;
    } & DefaultSession["user"];
  }

  interface User {
    organizationId: string;
    sessionVersion?: number;
  }
}
