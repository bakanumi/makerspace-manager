"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { changePassword, confirmMfaSetup, disableMfa, startMfaSetup } from "./security-actions";

function Field(props: React.ComponentProps<typeof Input> & { label: string; id: string }) {
  const { label, id, ...input } = props;
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...input} />
    </div>
  );
}

export function SecuritySettings({
  mfaEnabled,
  recoveryCodesLeft,
}: {
  mfaEnabled: boolean;
  recoveryCodesLeft: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  /** onSubmit statt action, damit React die Eingaben bei Fehlern nicht leert */
  const submit =
    (handler: (formData: FormData) => Promise<void>) => (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const formData = new FormData(e.currentTarget);
      startTransition(() => handler(formData));
    };

  const handlePassword = submit(async (formData) => {
    const result = await changePassword(formData);
    if (result?.error) toast.error(result.error);
  });

  const handleStart = submit(async (formData) => {
    const result = await startMfaSetup(formData);
    if (result.qr && result.secret) setSetup({ qr: result.qr, secret: result.secret });
    else toast.error(result.error ?? "Fehler");
  });

  const handleConfirm = submit(async (formData) => {
    const result = await confirmMfaSetup(formData);
    if (result.recoveryCodes) {
      setSetup(null);
      setRecoveryCodes(result.recoveryCodes);
      toast.success("Zwei-Faktor-Anmeldung ist aktiv");
    } else toast.error(result.error ?? "Fehler");
  });

  const handleDisable = submit(async (formData) => {
    const result = await disableMfa(formData);
    if (result.success) {
      toast.success("Zwei-Faktor-Anmeldung ist ausgeschaltet");
      router.refresh();
    } else toast.error(result.error ?? "Fehler");
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Passwort ändern</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handlePassword} className="space-y-4">
            <Field label="Aktuelles Passwort" id="pw-current" name="current" type="password" autoComplete="current-password" required />
            <Field label="Neues Passwort (mind. 8 Zeichen)" id="pw-next" name="next" type="password" autoComplete="new-password" minLength={8} required />
            <Field label="Neues Passwort wiederholen" id="pw-repeat" name="repeat" type="password" autoComplete="new-password" required />
            <p className="text-muted-foreground text-xs">
              Danach wirst du auf allen Geräten abgemeldet und meldest dich neu an.
            </p>
            <Button type="submit" disabled={pending}>Passwort ändern</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Zwei-Faktor-Anmeldung</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {recoveryCodes ? (
            <>
              <p>
                <strong>Speichere diese Notfallcodes jetzt.</strong> Sie werden nur dieses eine Mal
                angezeigt. Ohne Handy kommst du nur damit in dein Konto, jeder Code gilt einmal.
              </p>
              <pre className="bg-muted rounded-md p-3 font-mono text-sm">{recoveryCodes.join("\n")}</pre>
              <Button
                type="button"
                onClick={() => {
                  setRecoveryCodes(null);
                  router.refresh();
                }}
              >
                Ich habe die Codes gespeichert
              </Button>
            </>
          ) : mfaEnabled ? (
            <form onSubmit={handleDisable} className="space-y-4">
              <p>
                Aktiv. Beim Anmelden wird zusätzlich ein Code abgefragt. Übrige Notfallcodes:{" "}
                {recoveryCodesLeft}
              </p>
              <Field label="Passwort" id="mfa-off-password" name="password" type="password" autoComplete="current-password" required />
              <Field label="Code aus der App oder Notfallcode" id="mfa-off-code" name="code" autoComplete="one-time-code" required />
              <Button type="submit" variant="destructive" disabled={pending}>Ausschalten</Button>
            </form>
          ) : setup ? (
            <form onSubmit={handleConfirm} className="space-y-4">
              <p>
                1. Scanne den QR-Code mit deiner Authenticator-App (z.B. Google Authenticator,
                Microsoft Authenticator, Aegis).
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={setup.qr} alt="QR-Code für die Authenticator-App" width={220} height={220} className="rounded-md" />
              <p className="text-muted-foreground break-all text-xs">
                Scannen nicht möglich? Gib diesen Schlüssel von Hand ein: {setup.secret}
              </p>
              <Field label="2. Gib den 6-stelligen Code aus der App ein" id="mfa-code" name="code" inputMode="numeric" autoComplete="one-time-code" required />
              <div className="flex gap-2">
                <Button type="submit" disabled={pending}>Aktivieren</Button>
                <Button type="button" variant="ghost" onClick={() => setSetup(null)}>Abbrechen</Button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleStart} className="space-y-4">
              <p>
                Nicht aktiv. Damit braucht man zum Anmelden außer dem Passwort auch einen Code von
                deinem Handy.
              </p>
              <Field label="Zum Einrichten: dein Passwort" id="mfa-password" name="password" type="password" autoComplete="current-password" required />
              <Button type="submit" disabled={pending}>Einrichten</Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
