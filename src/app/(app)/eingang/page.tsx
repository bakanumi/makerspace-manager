import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireOrgId } from "@/lib/session";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { money } from "./money";
import { RowActions } from "./row-actions";
import { UploadForm } from "./upload-form";

export default async function EingangPage() {
  const organizationId = await requireOrgId();
  const invoices = await prisma.incomingInvoice.findMany({
    where: { organizationId },
    orderBy: { receivedAt: "desc" },
    // ohne fileData/xml, die Liste braucht die Dateien nicht
    select: {
      id: true,
      fileName: true,
      format: true,
      sellerName: true,
      invoiceNumber: true,
      issueDate: true,
      dueDate: true,
      totalGross: true,
      currency: true,
      paidAt: true,
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Rechnungseingang</h1>
          <p className="text-muted-foreground text-sm">
            ZUGFeRD-PDFs und XRechnung-XML hochladen, lesen und aufbewahren
          </p>
        </div>
        <UploadForm />
      </div>

      {invoices.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          Noch keine Eingangsrechnung abgelegt.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Absender / Nummer</TableHead>
                <TableHead className="hidden sm:table-cell">Datum</TableHead>
                <TableHead className="hidden md:table-cell">Fällig</TableHead>
                <TableHead className="text-right">Betrag</TableHead>
                <TableHead className="hidden md:table-cell">Format</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((inv) => (
                <TableRow key={inv.id}>
                  <TableCell>
                    <Link href={`/eingang/${inv.id}`} className="font-medium hover:underline">
                      {inv.sellerName ?? inv.fileName}
                    </Link>
                    <div className="text-muted-foreground text-xs">{inv.invoiceNumber ?? inv.fileName}</div>
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden sm:table-cell">
                    {inv.issueDate ? formatDate(inv.issueDate) : "–"}
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden md:table-cell">
                    {inv.dueDate ? formatDate(inv.dueDate) : "–"}
                  </TableCell>
                  <TableCell className="text-right">
                    {money(inv.totalGross === null ? null : Number(inv.totalGross), inv.currency)}
                    {inv.paidAt && (
                      <Badge variant="secondary" className="ml-2">
                        bezahlt
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden md:table-cell">{inv.format}</TableCell>
                  <TableCell>
                    <RowActions id={inv.id} paid={!!inv.paidAt} name={inv.fileName} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
