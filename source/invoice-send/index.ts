import type { Kysely } from "kysely";
import { readInvoice } from "@sharadox/invoice-web-library/invoice-read";
import { InvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";
import { callProvider } from "@sharadox/invoice-web-library/provider-call";
import type { InvoiceDatabase } from "@sharadox/invoice-web-library/invoice-database/type";
import type { InvoiceOptions } from "@sharadox/invoice-web-library/invoice-options/type";
import type { ProviderEmail } from "@sharadox/invoice-web-library/invoicing-provider/type";
import type { Invoice } from "@sharadox/invoice-web-library/invoice/type";

/**
 * Emails a final document to the client: through its provider when the provider issued it and can (`email`), else
 * through the application's `deliver` (its own email with the PDF attached); then records `invoice_sent` (once) and
 * tells `invoice-sent`. Sending again is allowed. Refusals: `invoice-missing`, `invoice-draft`, `invoice-canceled`,
 * `email-invalid`, `provider-unsupported` (neither can send it).
 *
 * @example
 * await sendInvoice(database, { invoiceId, to: "ana@example.com" }, options);
 */
export async function sendInvoice(
  database: Kysely<InvoiceDatabase>,
  { invoiceId, ...email }: { invoiceId: string } & ProviderEmail,
  options: InvoiceOptions,
): Promise<Invoice> {
  const { provider, configuration, deliver, onEvent } = options;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.to) || email.to.length > 254) throw new InvoiceRefusal("email-invalid");
  const invoice = await readInvoice(database, invoiceId, configuration.currency);
  if (!invoice) throw new InvoiceRefusal("invoice-missing");
  if (invoice.state === "canceled") throw new InvoiceRefusal("invoice-canceled");
  if (invoice.origin === "draft") throw new InvoiceRefusal("invoice-draft");
  if (invoice.origin === provider.identifier && provider.capabilities.includes("email"))
    await callProvider(() => provider.send({ kind: invoice.kind, externalId: invoice.externalId! }, email));
  else if (deliver) await deliver(invoice, email);
  else throw new InvoiceRefusal("provider-unsupported");
  await database
    .insertInto("invoice_sent")
    .values({ invoice_id: invoiceId })
    .onConflict((conflict) => conflict.column("invoice_id").doNothing())
    .execute();
  const sent = (await readInvoice(database, invoiceId, configuration.currency))!;
  await onEvent?.({ type: "invoice-sent", invoice: sent });
  return sent;
}
