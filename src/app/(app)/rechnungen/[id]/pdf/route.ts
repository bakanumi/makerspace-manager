import { NextResponse } from "next/server";
import { requireOrgId } from "@/lib/session";
import { getEInvoice } from "@/lib/einvoice/invoice";
import { renderInvoicePdf } from "@/lib/einvoice/pdf";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const organizationId = await requireOrgId();
  const { id } = await params;

  const result = await getEInvoice(organizationId, id);
  if (!result) {
    return NextResponse.json({ error: "Rechnung nicht gefunden" }, { status: 404 });
  }

  // Ohne vollständige Angaben gibt es nur ein einfaches PDF, im Dateinamen erkennbar
  const pdf = result.ok ? result.pdf : await renderInvoicePdf(result.model, result.look);
  const filename = result.ok ? `${result.number}.pdf` : `${result.number}-keine-E-Rechnung.pdf`;

  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename.replace(/[^\w.\-]/g, "_")}"`,
    },
  });
}
