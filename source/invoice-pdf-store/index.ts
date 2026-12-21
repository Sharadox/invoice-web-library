import type { Kysely } from "kysely";
import { removeFiles } from "@sharadox/file-web-library/file-delete";
import { insertFile } from "@sharadox/file-web-library/file-record";
import { checkUpload } from "@sharadox/file-web-library/upload-check";
import { InvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";
import type { FileServer } from "@sharadox/file-web-library/file-server/type";
import type { InvoiceFileDatabase } from "@sharadox/invoice-web-library/test-invoice-database/type";

/** The largest PDF kept for a document. */
export const INVOICE_PDF_MAXIMUM_BYTES = 20 * 1024 * 1024;

/**
 * Stores a document's PDF (a provider's) with file-web-library: checked as any upload is (`checkUpload`, PDF only:
 * no JavaScript, actions or embedded files), its file row (thing `invoice`) and the document's `invoice_file` in one
 * transaction, then its object (a storage that fails removes the row again and throws). Answers the file's id.
 * Refusals: `file-not-pdf`.
 *
 * @example
 * const fileId = await storeInvoicePdf(server, invoiceId, bytes);
 */
export async function storeInvoicePdf(
  server: FileServer<InvoiceFileDatabase>,
  invoiceId: string,
  bytes: Uint8Array,
): Promise<string> {
  const check = await checkUpload(bytes, {
    declaredType: "application/pdf",
    types: ["pdf"],
    maximumPdfBytes: INVOICE_PDF_MAXIMUM_BYTES,
  });
  if (!check.accepted) throw new InvoiceRefusal("file-not-pdf");
  const { fileId, key } = await insertFile(server, {
    thing: "invoice",
    contentType: check.contentType,
    byteSize: bytes.length,
    link: async (transaction: Kysely<InvoiceFileDatabase>, id) => {
      await transaction.insertInto("invoice_file").values({ invoice_id: invoiceId, file_id: id }).execute();
    },
  });
  try {
    await server.fileStorage.put(key, bytes, check.contentType);
  } catch (error) {
    await server.database.deleteFrom("invoice_file").where("file_id", "=", fileId).execute();
    await removeFiles(server, { fileIds: [fileId] });
    throw error;
  }
  return fileId;
}
