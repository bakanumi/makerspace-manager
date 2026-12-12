import { NextResponse } from "next/server";
import { requireOrgId } from "@/lib/session";
import { getEInvoice } from "@/lib/einvoice/invoice";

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
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 422 });
  }

  return new NextResponse(result.xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="${result.number.replace(/[^\w.\-]/g, "_")}.xml"`,
    },
  });
}
