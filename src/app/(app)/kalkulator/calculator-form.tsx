"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/number-input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { DurationInput } from "@/components/duration-input";
import { computeCalculation } from "@/lib/calculation";
import { formatCurrency } from "@/lib/format";
import { saveCalculation } from "./actions";

type DeviceOption = {
  id: string;
  name: string;
  powerConsumptionKw: number;
  wearFactor: number;
};

type MaterialOption = {
  id: string;
  name: string;
  type: string;
  unit: string;
  pricePerUnit: number;
};

const unitLabel: Record<string, string> = {
  GRAMM: "g",
  MILLILITER: "ml",
  STUECK: "Stk",
  METER: "m",
};

export function CalculatorForm({
  devices,
  materials,
  defaults,
}: {
  devices: DeviceOption[];
  materials: MaterialOption[];
  defaults: { electricityPrice: number; hourlyRate: number; marginPercent: number };
}) {
  const [name, setName] = useState("");
  const [deviceId, setDeviceId] = useState(devices[0]?.id ?? "");
  const [timeHours, setTimeHours] = useState(1);
  const [laborHours, setLaborHours] = useState(0);
  const [hourlyRate, setHourlyRate] = useState(defaults.hourlyRate);
  const [electricityPrice, setElectricityPrice] = useState(defaults.electricityPrice);
  const [marginPercent, setMarginPercent] = useState(defaults.marginPercent);
  const [lines, setLines] = useState<{ materialId: string; amount: number }[]>([]);
  const [isPending, startTransition] = useTransition();

  const device = devices.find((d) => d.id === deviceId);

  const result = useMemo(() => {
    if (!device) return null;
    return computeCalculation({
      deviceWearFactor: device.wearFactor,
      devicePowerConsumptionKw: device.powerConsumptionKw,
      timeHours,
      laborHours,
      hourlyRate,
      electricityPrice,
      marginPercent,
      materialLines: lines.map((l) => ({
        amount: l.amount,
        pricePerUnit: materials.find((m) => m.id === l.materialId)?.pricePerUnit ?? 0,
      })),
    });
  }, [device, timeHours, laborHours, hourlyRate, electricityPrice, marginPercent, lines, materials]);

  const addLine = () => {
    const firstUnused = materials.find((m) => !lines.some((l) => l.materialId === m.id));
    setLines([...lines, { materialId: firstUnused?.id ?? materials[0]?.id ?? "", amount: 0 }]);
  };

  const updateLine = (index: number, patch: Partial<{ materialId: string; amount: number }>) => {
    setLines(lines.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  };

  const removeLine = (index: number) => {
    setLines(lines.filter((_, i) => i !== index));
  };

  const handleSave = () => {
    if (!deviceId) {
      toast.error("Bitte ein Gerät auswählen");
      return;
    }
    startTransition(async () => {
      const res = await saveCalculation({
        name: name || undefined,
        deviceId,
        timeHours,
        laborHours,
        hourlyRate,
        electricityPrice,
        marginPercent,
        materialLines: lines.filter((l) => l.materialId && l.amount > 0),
      });
      if (res.success) {
        toast.success("Kalkulation gespeichert");
        setName("");
      } else {
        toast.error(res.error ?? "Fehler beim Speichern");
      }
    });
  };

  if (devices.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Lege zuerst ein Gerät unter Inventar → Geräte an, um den Kalkulator zu nutzen.
      </p>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader>
          <CardTitle>Kalkulation</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="k-name">Bezeichnung (optional)</Label>
            <Input
              id="k-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z.B. Schlüsselanhänger Drache"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="k-device">Gerät</Label>
              <NativeSelect id="k-device" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="k-time">Druck-/Gravurzeit</Label>
              <DurationInput id="k-time" value={timeHours} onChange={setTimeHours} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="k-labor">Arbeitszeit</Label>
              <DurationInput id="k-labor" value={laborHours} onChange={setLaborHours} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="k-rate">Stundensatz (€)</Label>
              <NumberInput id="k-rate" value={hourlyRate} onValueChange={setHourlyRate} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="k-electricity">Strompreis (€/kWh)</Label>
              <NumberInput id="k-electricity" value={electricityPrice} onValueChange={setElectricityPrice} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="k-margin">Gewinnmarge (%)</Label>
              <NumberInput id="k-margin" value={marginPercent} onValueChange={setMarginPercent} />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Material</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1"
                onClick={addLine}
                disabled={materials.length === 0}
              >
                <Plus className="h-3.5 w-3.5" />
                Material hinzufügen
              </Button>
            </div>
            {materials.length === 0 && (
              <p className="text-muted-foreground text-xs">
                Kein Material erfasst – Kalkulation läuft auch ohne Material.
              </p>
            )}
            {lines.map((line, i) => (
              <div key={i} className="space-y-2 rounded-md border p-2">
                <div className="flex items-center gap-2">
                  <NativeSelect
                    className="min-w-0 flex-1"
                    aria-label="Material"
                    value={line.materialId}
                    onChange={(e) => updateLine(i, { materialId: e.target.value })}
                  >
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.type})
                      </option>
                    ))}
                  </NativeSelect>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-10 shrink-0 md:size-8"
                    aria-label="Material entfernen"
                    onClick={() => removeLine(i)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <label className="flex items-center gap-2">
                  <span className="text-muted-foreground text-xs">Verbrauch</span>
                  <NumberInput
                    className="w-28"
                    value={line.amount}
                    onValueChange={(amount) => updateLine(i, { amount })}
                  />
                  <span className="text-muted-foreground text-xs">
                    {unitLabel[materials.find((m) => m.id === line.materialId)?.unit ?? ""] ?? ""}
                  </span>
                </label>
              </div>
            ))}
          </div>

          <Button className="hidden lg:inline-flex" onClick={handleSave} disabled={isPending}>
            {isPending ? "Speichern…" : "Kalkulation speichern"}
          </Button>
        </CardContent>
      </Card>

      <Card className="h-fit lg:sticky lg:top-4">
        <CardHeader>
          <CardTitle>Ergebnis</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <Row label="Materialkosten" value={result?.materialCost ?? 0} />
          <Row label="Stromkosten" value={result?.electricityCost ?? 0} />
          <Row label="Verschleiß/Abschreibung" value={result?.wearCost ?? 0} />
          <Row label="Arbeitszeit" value={result?.laborCost ?? 0} />
          <div className="border-t pt-2">
            <Row label="Selbstkosten" value={result?.costPrice ?? 0} bold />
          </div>
          <div className="border-t pt-2">
            <Row label="Verkaufspreis" value={result?.sellingPrice ?? 0} bold accent />
          </div>
        </CardContent>
      </Card>

      {/* Handy/Tablet: Preis und Speichern bleiben unten sichtbar */}
      <div className="bg-background sticky bottom-0 z-10 -mx-4 -mb-4 flex items-center justify-between gap-3 border-t px-4 py-3 md:-mx-6 md:-mb-6 md:px-6 lg:hidden">
        <div>
          <div className="text-muted-foreground text-xs">Verkaufspreis</div>
          <div className="text-lg font-semibold">{formatCurrency(result?.sellingPrice ?? 0)}</div>
        </div>
        <Button className="h-10" onClick={handleSave} disabled={isPending}>
          {isPending ? "Speichern…" : "Kalkulation speichern"}
        </Button>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  bold,
  accent,
}: {
  label: string;
  value: number;
  bold?: boolean;
  accent?: boolean;
}) {
  return (
    <div className={`flex justify-between ${bold ? "font-semibold" : ""}`}>
      <span className={accent ? "text-primary" : "text-muted-foreground"}>{label}</span>
      <span className={accent ? "text-primary" : ""}>{formatCurrency(value)}</span>
    </div>
  );
}
