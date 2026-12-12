"use client";

import { useRef, useTransition } from "react";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { uploadIncomingInvoices } from "./actions";

export function UploadForm() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files?.length) return;
    const formData = new FormData();
    for (const file of files) formData.append("files", file);

    startTransition(async () => {
      try {
        const result = await uploadIncomingInvoices(formData);
        if (result.added > 0) {
          toast.success(
            result.added === 1 ? "Rechnung abgelegt" : `${result.added} Rechnungen abgelegt`
          );
        }
        result.errors.forEach((error) => toast.error(error));
      } catch {
        toast.error("Hochladen fehlgeschlagen (zu groß oder keine Verbindung)");
      }
      if (inputRef.current) inputRef.current.value = "";
    });
  };

  return (
    <>
      <Button className="gap-1.5" disabled={pending} onClick={() => inputRef.current?.click()}>
        <Upload className="h-4 w-4" />
        {pending ? "Lädt…" : "Rechnung hochladen"}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.xml,application/pdf,application/xml,text/xml"
        multiple
        className="hidden"
        onChange={handleChange}
      />
    </>
  );
}
