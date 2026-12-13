"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const format = (value: number) => (value === 0 ? "" : String(value).replace(".", ","));

type NumberInputProps = Omit<
  React.ComponentProps<"input">,
  "value" | "onChange" | "type" | "defaultValue"
> & {
  value: number;
  onValueChange: (value: number) => void;
  /** Wert, solange das Feld leer ist */
  emptyValue?: number;
};

/**
 * Zahlenfeld für React-State. Während der Eingabe bleibt genau das stehen, was
 * getippt wurde (auch leer), statt sofort wieder eine 0 einzusetzen. Komma und
 * Punkt gehen beide, auf dem Handy erscheint der Ziffernblock.
 */
export function NumberInput({
  value,
  onValueChange,
  emptyValue = 0,
  placeholder = "0",
  onFocus,
  onBlur,
  ...props
}: NumberInputProps) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <Input
      {...props}
      type="text"
      inputMode="decimal"
      placeholder={placeholder}
      value={draft ?? format(value)}
      onFocus={(e) => {
        setDraft(format(value));
        const input = e.currentTarget;
        // erst nach dem Antippen markieren, sonst hebt iOS die Markierung wieder auf
        requestAnimationFrame(() => input.select());
        onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = e.target.value.trim();
        if (!/^\d*([.,]\d*)?$/.test(raw)) return;
        setDraft(raw);
        const parsed = Number(raw.replace(",", "."));
        onValueChange(raw === "" || Number.isNaN(parsed) ? emptyValue : parsed);
      }}
      onBlur={(e) => {
        setDraft(null);
        onBlur?.(e);
      }}
    />
  );
}

/** Ganze Stückzahl mit großen Tasten zum Antippen */
export function QuantityStepper({
  id,
  value,
  onValueChange,
}: {
  id?: string;
  value: number;
  onValueChange: (value: number) => void;
}) {
  const set = (next: number) => onValueChange(Math.max(1, Math.round(next)));

  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-10 shrink-0 md:size-8"
        aria-label="Eins weniger"
        disabled={value <= 1}
        onClick={() => set(value - 1)}
      >
        <Minus className="h-4 w-4" />
      </Button>
      <NumberInput
        id={id}
        className="w-14 text-center"
        value={value}
        emptyValue={1}
        onValueChange={set}
      />
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-10 shrink-0 md:size-8"
        aria-label="Eins mehr"
        onClick={() => set(value + 1)}
      >
        <Plus className="h-4 w-4" />
      </Button>
    </div>
  );
}
