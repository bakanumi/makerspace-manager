"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ImageUpload } from "@/components/image-upload";
import type { SenderProfile } from "@/generated/prisma/client";
import { saveSenderProfile } from "./actions";

export function SenderForm({ sender }: { sender: SenderProfile | null }) {
  const [pending, startTransition] = useTransition();

  // onSubmit statt action: so bleiben die Eingaben auch bei einem Fehler stehen
  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await saveSenderProfile(formData);
      if (res.success) toast.success("Gespeichert");
      else toast.error(res.error ?? "Fehler beim Speichern");
    });
  };

  const field = (
    name: keyof SenderProfile & string,
    label: string,
    props: React.ComponentProps<typeof Input> = {}
  ) => (
    <div className="space-y-2">
      <Label htmlFor={`sender-${name}`}>{label}</Label>
      <Input
        id={`sender-${name}`}
        name={name}
        defaultValue={(sender?.[name] as string | null | undefined) ?? ""}
        {...props}
      />
    </div>
  );

  return (
    <form onSubmit={handleSubmit}>
      <Card>
        <CardHeader>
          <CardTitle>Zweiter Firmenname (z. B. Webdesign)</CardTitle>
          <p className="text-muted-foreground text-sm">
            Für frei erfasste Rechnungen, mit eigenem Nummernkreis. Als Einzelunternehmen am besten
            mit deinem Vor- und Nachnamen, z. B. „Ways Webdesign – Vorname Nachname“.
          </p>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">{field("name", "Name", { required: true })}</div>
          {field("invoiceNumberPrefix", "Rechnungs-Präfix", {
            required: true,
            defaultValue: sender?.invoiceNumberPrefix ?? "WW",
          })}
          {field("email", "E-Mail", { type: "email" })}
          {field("phone", "Telefon")}
          <div className="space-y-2">
            <Label htmlFor="sender-logoUrl">Logo</Label>
            <ImageUpload id="sender-logoUrl" name="logoUrl" defaultValue={sender?.logoUrl ?? ""} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="sender-invoiceFooterText">Fußzeile (optional)</Label>
            <Textarea
              id="sender-invoiceFooterText"
              name="invoiceFooterText"
              rows={2}
              defaultValue={sender?.invoiceFooterText ?? ""}
            />
          </div>

          <p className="text-muted-foreground border-t pt-4 text-sm sm:col-span-2">
            Nur ausfüllen, wenn es von deiner Hauptfirma abweicht:
          </p>
          <div className="sm:col-span-2">{field("addressLine1", "Straße & Hausnummer")}</div>
          <div className="sm:col-span-2">{field("addressLine2", "Adresszusatz")}</div>
          {field("postalCode", "PLZ")}
          {field("city", "Ort")}
          {field("taxId", "Steuernummer / USt-ID")}
          {field("bankAccountName", "Kontoinhaber")}
          {field("iban", "IBAN")}
          {field("bic", "BIC")}

          <div className="sm:col-span-2">
            <Button type="submit" className="h-10 w-full sm:w-auto md:h-8" disabled={pending}>
              {pending ? "Speichern…" : "Zweiten Namen speichern"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
