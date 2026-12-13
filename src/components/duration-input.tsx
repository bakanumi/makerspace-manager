"use client";

import { NumberInput } from "@/components/number-input";

export function DurationInput({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: number;
  onChange: (hours: number) => void;
}) {
  const totalMinutes = Math.round(value * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  const update = (h: number, m: number) => {
    const clampedMinutes = Math.min(59, Math.max(0, m));
    onChange(Math.max(0, h) + clampedMinutes / 60);
  };

  return (
    <div className="flex items-center gap-1.5">
      <NumberInput
        id={id}
        className="w-16"
        value={hours}
        onValueChange={(h) => update(Math.floor(h), minutes)}
      />
      <span className="text-muted-foreground text-sm">Std</span>
      <NumberInput
        aria-label="Minuten"
        className="w-16"
        value={minutes}
        onValueChange={(m) => update(hours, Math.floor(m))}
      />
      <span className="text-muted-foreground text-sm">Min</span>
    </div>
  );
}
