/**
 * Why an invoice function refused (a reason key; words for it come from `INVOICE_WORDS` or the application):
 *
 * - `invoice-missing`, `file-missing`: no such thing;
 * - `files-missing`: the application gave no file storage for PDFs;
 * - `lines-invalid`, `amount-invalid`, `date-invalid`, `number-invalid`, `atcud-invalid`, `reason-invalid`,
 *   `email-invalid`, `period-invalid`, `payment-method-invalid`: a value that isn't one;
 * - `number-taken`: another recorded document has that number;
 * - `file-in-use`: that PDF is already another document's;
 * - `file-not-pdf`: the file given for a recorded document isn't a PDF;
 * - `invoice-draft`: not final yet (it can't be sent, credited, canceled or paid);
 * - `invoice-not-draft`: already final, so no document made elsewhere can be recorded for it;
 * - `invoice-canceled`: already canceled;
 * - `invoice-not-creditable`: only invoices and invoice-receipts take credit notes;
 * - `invoice-not-payable`: only invoices take receipts;
 * - `credit-exceeded`: the credit notes would take back more than the invoice's total;
 * - `payment-exceeded`: the receipts would cover more than the invoice's total;
 * - `cancel-too-late`: only a document dated today can be canceled (credit it instead);
 * - `invoice-in-use`: a credit note or a receipt depends on it (cancel those first);
 * - `provider-other`: another provider issued it, so this one can't change it;
 * - `provider-records-only`: the provider issues nothing (`recorded`), so a document can't be issued at once
 *   (`issueInvoice`, the `invoice-issue` operation): record the document made elsewhere instead (planned documents
 *   wait as drafts for it);
 * - `provider-unsupported`: the provider can't do that (the application does it: sends the PDF itself, say);
 * - `pdf-pending`: the provider is still making the PDF (ask again shortly);
 * - `provider-unavailable`, `provider-authentication`, `provider-refused`, `provider-missing`, `provider-conflict`:
 *   the provider failed (see `InvoicingProviderErrorIdentifier`).
 */
export type InvoiceRefusalReason =
  | "invoice-missing"
  | "file-missing"
  | "files-missing"
  | "lines-invalid"
  | "amount-invalid"
  | "date-invalid"
  | "number-invalid"
  | "atcud-invalid"
  | "reason-invalid"
  | "email-invalid"
  | "period-invalid"
  | "payment-method-invalid"
  | "number-taken"
  | "file-in-use"
  | "file-not-pdf"
  | "invoice-draft"
  | "invoice-not-draft"
  | "invoice-canceled"
  | "invoice-not-creditable"
  | "invoice-not-payable"
  | "credit-exceeded"
  | "payment-exceeded"
  | "cancel-too-late"
  | "invoice-in-use"
  | "provider-other"
  | "provider-records-only"
  | "provider-unsupported"
  | "pdf-pending"
  | "provider-unavailable"
  | "provider-authentication"
  | "provider-refused"
  | "provider-missing"
  | "provider-conflict";
