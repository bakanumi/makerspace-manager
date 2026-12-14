"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { NumberInput } from "@/components/number-input";
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { isoDay } from "@/lib/dates";
import { formatCurrency } from "@/lib/format";
import { UNITS } from "@/lib/units";
import { createManualInvoice } from "./actions";

type Row = {
  key: number;
  name: string;
  description: string;
  quantity: number;
  unit: string;
  /** Einheit wird selbst getippt */
  ownUnit: boolean;
  unitPrice: number;
};

const emptyRow = (key: number): Row => ({
  key,
  name: "",
  description: "",
  quantity: 1,
  unit: "HUR",
  ownUnit: false,
  unitPrice: 0,
});

const lineTotal = (row: Row) => Math.round(row.quantity * row.unitPrice * 100 + 1e-7) / 100;

export function ManualInvoiceDialog({
  customers,
  taxMode,
  mainName,
  sender,
}: {
  customers: { id: string; name: string }[];
  taxMode: "KLEINUNTERNEHMER" | "REGELBESTEUERUNG";
  mainName: string;
  /** zweiter Firmenname, falls eingerichtet */
  sender: { id: string; name: string } | null;
}) {
  const [open, setOpen] = useState(false);
  const [customerId, setCustomerId] = useState("");
  // frei erfasste Rechnungen sind meist die des zweiten Geschäfts
  const [senderId, setSenderId] = useState(sender?.id ?? "");
  const [serviceDay, setServiceDay] = useState("");
  const [rows, setRows] = useState<Row[]>([emptyRow(1)]);
  const [isPending, startTransition] = useTransition();

  const total = rows.reduce((sum, row) => sum + lineTotal(row), 0);
  const net = taxMode === "REGELBESTEUERUNG";

  const handleOpenChange = (next: boolean) => {
    if (next && !serviceDay) setServiceDay(isoDay(new Date()));
    setOpen(next);
  };

  const update = (key: number, patch: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const addRow = () =>
    setRows((current) => [...current, emptyRow(Math.max(0, ...current.map((r) => r.key)) + 1)]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!customerId) {
      toast.error("Bitte einen Kunden auswählen");
      return;
    }
    startTransition(async () => {
      const res = await createManualInvoice({
        customerId,
        senderId: senderId || null,
        serviceDay,
        items: rows.map((row) => ({
          name: row.name,
          description: row.description || undefined,
          quantity: row.quantity,
          unit: row.unit,
          unitPrice: row.unitPrice,
        })),
      });
      if (res.success) {
        toast.success("Rechnung erstellt");
        setCustomerId("");
        setServiceDay("");
        setRows([emptyRow(1)]);
        setOpen(false);
      } else {
        toast.error(res.error ?? "Fehler beim Erstellen");
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button className="h-10 gap-1.5 md:h-8" />}>
        <Plus className="h-4 w-4" />
        Neue Rechnung
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Neue Rechnung</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          {sender && (
            <div className="space-y-1.5">
              <Label htmlFor="mi-sender">Absender</Label>
              <NativeSelect id="mi-sender" value={senderId} onChange={(e) => setSenderId(e.target.value)}>
                <option value={sender.id}>{sender.name}</option>
                <option value="">{mainName}</option>
              </NativeSelect>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="mi-customer">Kunde</Label>
            <NativeSelect id="mi-customer" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="" disabled>
                Kunde wählen
              </option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
            {customers.length === 0 && (
              <p className="text-muted-foreground text-xs">
                Lege zuerst unter{" "}
                <Link href="/kunden" className="underline">
                  Kunden
                </Link>{" "}
                einen Kunden an.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mi-date">Leistungsdatum</Label>
            <Input id="mi-date" type="date" value={serviceDay} onChange={(e) => setServiceDay(e.target.value)} required />
          </div>

          <div className="space-y-2">
            <Label>Positionen{net ? " (Preise netto)" : ""}</Label>
            {rows.map((row) => (
              <div key={row.key} className="space-y-2 rounded-md border p-2">
                <div className="flex items-center gap-2">
                  <Input
                    className="min-w-0 flex-1"
                    aria-label="Bezeichnung"
                    placeholder="Bezeichnung, z.B. Website-Erstellung"
                    value={row.name}
                    onChange={(e) => update(row.key, { name: e.target.value })}
                    maxLength={200}
                    required
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-10 shrink-0 md:size-8"
                    aria-label="Position entfernen"
                    disabled={rows.length === 1}
                    onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <Textarea
                  aria-label="Beschreibung"
                  placeholder="Beschreibung (optional)"
                  rows={2}
                  maxLength={1000}
                  value={row.description}
                  onChange={(e) => update(row.key, { description: e.target.value })}
                />
                <div className="flex flex-wrap items-end gap-2">
                  <label className="space-y-1">
                    <span className="text-muted-foreground block text-xs">Menge</span>
                    <NumberInput className="w-20" value={row.quantity} onValueChange={(quantity) => update(row.key, { quantity })} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-muted-foreground block text-xs">Einheit</span>
                    <NativeSelect
                      className="w-28"
                      value={row.ownUnit ? "own" : row.unit}
                      onChange={(e) =>
                        update(
                          row.key,
                          e.target.value === "own"
                            ? { ownUnit: true, unit: "" }
                            : { ownUnit: false, unit: e.target.value }
                        )
                      }
                    >
                      {UNITS.map((u) => (
                        <option key={u.code} value={u.code}>
                          {u.label}
                        </option>
                      ))}
                      <option value="own">eigene …</option>
                    </NativeSelect>
                  </label>
                  {row.ownUnit && (
                    <label className="space-y-1">
                      <span className="text-muted-foreground block text-xs">Eigene Einheit</span>
                      <Input
                        className="w-28"
                        placeholder="z.B. Seite"
                        maxLength={20}
                        value={row.unit}
                        onChange={(e) => update(row.key, { unit: e.target.value })}
                        required
                        autoFocus
                      />
                    </label>
                  )}
                  <label className="space-y-1">
                    <span className="text-muted-foreground block text-xs">Einzelpreis (€)</span>
                    <NumberInput className="w-24" value={row.unitPrice} onValueChange={(unitPrice) => update(row.key, { unitPrice })} />
                  </label>
                  <span className="ml-auto pb-2 font-medium md:pb-1.5">{formatCurrency(lineTotal(row))}</span>
                </div>
              </div>
            ))}
            <Button type="button" variant="outline" className="h-10 w-full gap-1 md:h-8" onClick={addRow}>
              <Plus className="h-4 w-4" />
              Position hinzufügen
            </Button>
          </div>

          <DialogActions className="justify-between">
            <div>
              <div className="text-muted-foreground text-xs">{net ? "Summe netto" : "Summe"}</div>
              <div className="text-lg font-semibold">{formatCurrency(total)}</div>
            </div>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Erstellen…" : "Rechnung erstellen"}
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
