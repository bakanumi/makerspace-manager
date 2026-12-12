"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { signIn } from "@/auth";

export type LoginState = { error?: string; needsCode?: boolean };

export async function loginAction(
  _prevState: LoginState,
  formData: FormData
): Promise<LoginState> {
  const email = formData.get("email");
  const password = formData.get("password");
  const code = (formData.get("code") as string | null)?.trim() ?? "";
  const callbackUrl = (formData.get("callbackUrl") as string) || "/";

  try {
    await signIn("credentials", { email, password, code, redirectTo: callbackUrl });
    return {};
  } catch (error) {
    if (error instanceof CredentialsSignin) {
      if (error.code === "mfa_required") return { needsCode: true };
      if (error.code === "mfa_invalid") return { needsCode: true, error: "Der Code ist falsch." };
      if (error.code === "mfa_locked") {
        return { needsCode: true, error: "Zu viele Fehlversuche. Bitte warte 15 Minuten." };
      }
    }
    if (error instanceof AuthError) {
      return { error: "E-Mail oder Passwort ist falsch." };
    }
    throw error;
  }
}
