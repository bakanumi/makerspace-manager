"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deleteLatestInvoice } from "./actions";

export function DeleteInvoiceButton({ invoiceId, number }: { invoiceId: string; number: string }) {
  const [isPending, startTransition] = useTransition();

  const handleClick = () => {
    const question =
      `Rechnung ${number} löschen?\n\nNur wenn sie noch NICHT verschickt wurde. Die Nummer wird wieder frei.\n\n` +
      "Eine verschickte Rechnung stornierst du stattdessen mit der Korrekturrechnung.";
    if (!confirm(question)) return;
    startTransition(async () => {
      const res = await deleteLatestInvoice(invoiceId);
      if (res.success) toast.success(`${number} gelöscht`);
      else toast.error(res.error ?? "Fehler beim Löschen");
    });
  };

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      disabled={isPending}
      onClick={handleClick}
      title="Löschen (nur wenn noch nicht verschickt)"
    >
      <Trash2 className="h-3.5 w-3.5" />
    </Button>
  );
}
