"use server";

import { createHash } from "crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireOrgId } from "@/lib/session";
import { parseUpload } from "@/lib/einvoice/parse";

const MAX_BYTES = 10 * 1024 * 1024;

export type UploadResult = { added: number; errors: string[] };

export async function uploadIncomingInvoices(formData: FormData): Promise<UploadResult> {
  const organizationId = await requireOrgId();
  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);

  const result: UploadResult = { added: 0, errors: [] };
  for (const file of files) {
    if (file.size > MAX_BYTES) {
      result.errors.push(`${file.name}: größer als 10 MB`);
      continue;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const known = await prisma.incomingInvoice.findUnique({
      where: { organizationId_sha256: { organizationId, sha256 } },
      select: { id: true },
    });
    if (known) {
      result.errors.push(`${file.name}: ist bereits abgelegt`);
      continue;
    }

    const parsed = await parseUpload(bytes);
    if (!parsed) {
      result.errors.push(`${file.name}: weder PDF noch XML`);
      continue;
    }

    const invoice = parsed.invoice;
    await prisma.incomingInvoice.create({
      data: {
        organizationId,
        fileName: file.name,
        mimeType: parsed.mimeType,
        fileData: bytes,
        sha256,
        format: parsed.format,
        xml: parsed.xml,
        sellerName: invoice?.seller.name,
        invoiceNumber: invoice?.number,
        issueDate: invoice?.issueDate ? new Date(invoice.issueDate) : null,
        dueDate: invoice?.dueDate ? new Date(invoice.dueDate) : null,
        totalGross:
          invoice?.gross !== null && invoice?.gross !== undefined && Math.abs(invoice.gross) < 1e10
            ? invoice.gross
            : null,
        currency: invoice?.currency,
      },
    });
    result.added++;
  }

  revalidatePath("/eingang");
  return result;
}

export async function setIncomingPaid(id: string, paid: boolean) {
  const organizationId = await requireOrgId();
  await prisma.incomingInvoice.update({
    where: { id, organizationId },
    data: { paidAt: paid ? new Date() : null },
  });
  revalidatePath("/eingang");
}

export async function deleteIncomingInvoice(id: string) {
  const organizationId = await requireOrgId();
  await prisma.incomingInvoice.delete({ where: { id, organizationId } });
  revalidatePath("/eingang");
}
