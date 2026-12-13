"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { isoDay } from "@/lib/dates";
import { createInvoiceForOrder } from "./actions";

export function NewInvoiceButton({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState(false);
  const [serviceDay, setServiceDay] = useState("");
  const [isPending, startTransition] = useTransition();

  const handleOpenChange = (next: boolean) => {
    // beim Öffnen mit heute vorbelegen
    if (next) setServiceDay(isoDay(new Date()));
    setOpen(next);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await createInvoiceForOrder(orderId, serviceDay);
      if (res.success) {
        toast.success("Rechnung erstellt");
        setOpen(false);
      } else {
        toast.error(res.error ?? "Fehler beim Erstellen");
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button size="sm" variant="outline" className="h-10 gap-1.5 md:h-7" />}>
        <FileText className="h-3.5 w-3.5" />
        Rechnung erstellen
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rechnung erstellen</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="inv-service-date">Leistungsdatum</Label>
            <Input
              id="inv-service-date"
              type="date"
              value={serviceDay}
              onChange={(e) => setServiceDay(e.target.value)}
              required
            />
            <p className="text-muted-foreground text-xs">
              Der Tag, an dem geliefert bzw. die Arbeit erledigt wurde. Das Rechnungsdatum ist
              immer heute.
            </p>
          </div>
          <DialogActions>
            <Button className="w-full sm:w-auto" type="submit" disabled={isPending}>
              {isPending ? "Erstellen…" : "Rechnung erstellen"}
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
