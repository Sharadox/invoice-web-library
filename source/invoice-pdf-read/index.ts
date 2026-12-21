import type { Kysely } from "kysely";
import { readInvoice } from "@sharadox/invoice-web-library/invoice-read";
import { InvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";
import { callProvider } from "@sharadox/invoice-web-library/provider-call";
import { storeInvoicePdf } from "@sharadox/invoice-web-library/invoice-pdf-store";
import type { InvoiceOptions } from "@sharadox/invoice-web-library/invoice-options/type";
import type { InvoiceFileDatabase } from "@sharadox/invoice-web-library/test-invoice-database/type";

/**
 * A document's PDF as a file (file-web-library's id, which the application serves at `/file/<id>.pdf`): the one
 * stored, or the provider's, fetched and stored the first time. Refusals: `invoice-missing`, `invoice-draft`,
 * `files-missing` (no storage given), `provider-other` (another provider issued it), `provider-unsupported`,
 * `pdf-pending` (the provider is still making it: ask again shortly).
 *
 * @example
 * const { fileId } = await readInvoicePdf(database, invoiceId, options);
 */
export async function readInvoicePdf(
  database: Kysely<InvoiceFileDatabase>,
  invoiceId: string,
  options: InvoiceOptions,
): Promise<{ fileId: string }> {
  const { provider, configuration, files } = options;
  const invoice = await readInvoice(database, invoiceId, configuration.currency);
  if (!invoice) throw new InvoiceRefusal("invoice-missing");
  if (invoice.fileId) return { fileId: invoice.fileId };
  if (invoice.origin === "draft") throw new InvoiceRefusal("invoice-draft");
  if (!files) throw new InvoiceRefusal("files-missing");
  if (invoice.origin !== provider.identifier) throw new InvoiceRefusal("provider-other");
  if (!provider.capabilities.includes("pdf")) throw new InvoiceRefusal("provider-unsupported");
  const bytes = await callProvider(() => provider.readPdf({ kind: invoice.kind, externalId: invoice.externalId! }));
  if (!bytes) throw new InvoiceRefusal("pdf-pending");
  return { fileId: await storeInvoicePdf({ ...files, database }, invoiceId, bytes) };
}
