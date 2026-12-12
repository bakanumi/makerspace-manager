"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { loginAction, type LoginState } from "./actions";

const initialState: LoginState = {};

export function LoginForm({ callbackUrl }: { callbackUrl: string }) {
  const [state, formAction, pending] = useActionState(loginAction, initialState);
  // gesteuerte Felder: React leert das Formular nach dem Absenden, für den zweiten
  // Schritt (Code) müssen E-Mail und Passwort erhalten bleiben
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  return (
    <Card>
      <CardContent className="pt-6">
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="callbackUrl" value={callbackUrl} />
          <div className="space-y-2">
            <Label htmlFor="email">E-Mail</Label>
            <Input id="email" name="email" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Passwort</Label>
            <Input id="password" name="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {state.needsCode && (
            <div className="space-y-2">
              <Label htmlFor="code">Code aus der Authenticator-App</Label>
              <Input id="code" name="code" autoComplete="one-time-code" required autoFocus />
              <p className="text-muted-foreground text-xs">
                Handy nicht zur Hand? Du kannst auch einen Notfallcode eingeben.
              </p>
            </div>
          )}
          {state.error && (
            <p className="text-destructive text-sm">{state.error}</p>
          )}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Anmelden…" : "Anmelden"}
          </Button>
          <p className="text-muted-foreground text-center text-sm">
            Neues Unternehmen?{" "}
            <Link href="/register" className="text-foreground underline">
              Konto erstellen
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
