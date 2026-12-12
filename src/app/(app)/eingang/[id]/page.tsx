import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireOrgId } from "@/lib/session";
import { parseInvoiceXml, type ParsedParty } from "@/lib/einvoice/parse";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatNumber } from "@/lib/format";
import { money } from "../money";

function PartyCard({ title, party }: { title: string; party: ParsedParty }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="text-sm">
        <div className="font-medium">{party.name ?? "–"}</div>
        <div className="text-muted-foreground">{party.address}</div>
        {party.taxId && <div className="text-muted-foreground">Steuer-Nr./USt-ID: {party.taxId}</div>}
      </CardContent>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}

export default async function EingangDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const organizationId = await requireOrgId();
  const { id } = await params;
  const stored = await prisma.incomingInvoice.findUnique({
    where: { id, organizationId },
    select: { fileName: true, mimeType: true, format: true, xml: true, receivedAt: true },
  });
  if (!stored) notFound();

  const invoice = stored.xml ? parseInvoiceXml(stored.xml) : null;
  const originalUrl = `/eingang/${id}/original`;
  const amount = (value: number | null) => money(value, invoice?.currency ?? null);
  const day = (value: string | null) => (value ? formatDate(value) : "–");

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/eingang" className="text-muted-foreground flex items-center gap-1 text-sm hover:underline">
        <ArrowLeft className="h-4 w-4" /> Zurück zum Eingang
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            {invoice ? `${invoice.isCreditNote ? "Gutschrift" : "Rechnung"} ${invoice.number ?? ""}` : stored.fileName}
          </h1>
          <p className="text-muted-foreground text-sm">
            {stored.format} · eingegangen am {formatDate(stored.receivedAt)}
          </p>
        </div>
        <a
          href={originalUrl}
          target="_blank"
          className="hover:bg-accent flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm"
        >
          <Download className="h-4 w-4" /> Originaldatei
        </a>
      </div>

      {!invoice ? (
        <p className="text-muted-foreground text-sm">
          {stored.mimeType === "application/pdf"
            ? "Dieses PDF enthält keine strukturierten Rechnungsdaten, es ist also keine E-Rechnung. Du kannst es über die Originaldatei ansehen."
            : "Die XML-Datei konnte nicht als Rechnung gelesen werden. Sie ist unverändert abgelegt."}
        </p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <PartyCard title="Von" party={invoice.seller} />
            <PartyCard title="An" party={invoice.buyer} />
          </div>

          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Position</TableHead>
                  <TableHead className="text-right">Menge</TableHead>
                  <TableHead className="text-right">Einzelpreis</TableHead>
                  <TableHead className="text-right">USt.</TableHead>
                  <TableHead className="text-right">Netto</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoice.lines.map((line, i) => (
                  <TableRow key={i}>
                    <TableCell className="whitespace-normal">{line.name}</TableCell>
                    <TableCell className="text-right">
                      {line.quantity === null ? "–" : formatNumber(line.quantity)}
                    </TableCell>
                    <TableCell className="text-right">{amount(line.unitPrice)}</TableCell>
                    <TableCell className="text-right">
                      {line.vatPercent === null ? "–" : `${formatNumber(line.vatPercent)} %`}
                    </TableCell>
                    <TableCell className="text-right">{amount(line.total)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <Card>
            <CardContent>
              <dl className="space-y-1 text-sm">
                <Row label="Rechnungsdatum" value={day(invoice.issueDate)} />
                <Row label="Fällig am" value={day(invoice.dueDate)} />
                <Row label="Netto" value={amount(invoice.net)} />
                <Row label="Umsatzsteuer" value={amount(invoice.tax)} />
                <Row label="Brutto" value={amount(invoice.gross)} />
                <Row label="Zu zahlen" value={<strong>{amount(invoice.payable)}</strong>} />
                {invoice.iban && <Row label="IBAN" value={invoice.iban} />}
                {invoice.paymentReference && <Row label="Verwendungszweck" value={invoice.paymentReference} />}
              </dl>
              {invoice.notes.map((note, i) => (
                <p key={i} className="text-muted-foreground mt-3 text-sm whitespace-pre-line">
                  {note}
                </p>
              ))}
            </CardContent>
          </Card>

          <p className="text-muted-foreground text-xs">
            Prüfe die IBAN vor der Überweisung, besonders bei unbekannten Absendern.
          </p>
        </>
      )}
    </div>
  );
}
