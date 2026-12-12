import { prisma } from "@/lib/prisma";
import { requireOrgId } from "@/lib/session";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const organizationId = await requireOrgId();
  const { id } = await params;
  const stored = await prisma.incomingInvoice.findUnique({
    where: { id, organizationId },
    select: { fileName: true, mimeType: true, fileData: true },
  });
  if (!stored) return new Response("Nicht gefunden", { status: 404 });

  // Fremde Dateien: XML nie im Browser ausführen lassen, nur herunterladen
  const disposition = stored.mimeType === "application/pdf" ? "inline" : "attachment";
  const asciiName = stored.fileName.replace(/[^\w.\-]/g, "_");

  return new Response(new Uint8Array(stored.fileData), {
    headers: {
      "Content-Type": stored.mimeType,
      "Content-Disposition": `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(stored.fileName)}`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
