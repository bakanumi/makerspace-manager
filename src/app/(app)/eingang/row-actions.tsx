"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Check, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deleteIncomingInvoice, setIncomingPaid } from "./actions";

export function RowActions({ id, paid, name }: { id: string; paid: boolean; name: string }) {
  const [isPending, startTransition] = useTransition();

  const handleDelete = () => {
    if (
      !confirm(
        `"${name}" endgültig löschen?\n\nNur für versehentliche Uploads: Echte Rechnungen müssen 8 Jahre aufbewahrt werden.`
      )
    )
      return;
    startTransition(async () => {
      await deleteIncomingInvoice(id);
      toast.success("Gelöscht");
    });
  };

  return (
    <div className="flex justify-end gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={isPending}
        title={paid ? "Als offen markieren" : "Als bezahlt markieren"}
        onClick={() => startTransition(() => setIncomingPaid(id, !paid))}
      >
        {paid ? <Undo2 className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
      </Button>
      <Button variant="ghost" size="icon-sm" disabled={isPending} title="Löschen" onClick={handleDelete}>
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}
