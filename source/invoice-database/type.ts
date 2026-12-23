import type { ColumnType, Generated } from "kysely";

/** The four audit columns every table has, kept by the audit trigger. */
export interface AuditColumns {
  created_at: ColumnType<Date, Date | string | undefined, never>;
  created_by: ColumnType<string | null, string | null | undefined, never>;
  last_updated_at: ColumnType<Date | null, never, never>;
  last_updated_by: ColumnType<string | null, never, never>;
}

/** A row's own id: a UUIDv7 the database makes unless given. */
export interface Row extends AuditColumns {
  id: Generated<string>;
}

/** A table holding nothing but the document it marks (a type or a fact). */
export interface InvoiceMark extends Row {
  invoice_id: string;
}

/** Postgres answers bigint as text: amounts are read back with `Number`. */
type Amount = ColumnType<string, number | string, number | string>;

export interface InvoiceTable extends Row {
  customer_party_id: string;
  total_amount: Amount;
  tax_amount: Amount;
  /** A date (`2027-03-29`), read back as text. */
  issued_on: ColumnType<string, string, string>;
}

export interface InvoiceCreditNoteOfTable extends InvoiceMark {
  credited_invoice_id: string;
  reason_text: string;
}

export interface InvoiceReceiptOfTable extends InvoiceMark {
  paid_invoice_id: string;
  /** How it was paid, as payment-web-library names it (`card`, `bank-transfer`…). */
  payment_method_identifier: string;
}

export interface InvoiceLineTable extends InvoiceMark {
  position: number;
  description: string;
  /** numeric(12,3), read back as text (`"2.500"`). */
  quantity: ColumnType<string, string, string>;
  unit_amount: Amount;
  tax_rate_basis_points: number;
}

export interface InvoiceDraftTable extends InvoiceMark {
  provider_identifier: string;
}

export interface InvoiceIssuedTable extends InvoiceMark {
  external_id: string;
  number: string;
  atcud: string;
}

export interface InvoiceInvoiceExpressTable extends InvoiceIssuedTable {
  permalink_token: string;
}

export interface InvoiceRecordedTable extends InvoiceMark {
  number: string;
  atcud: string;
}

/** A draft of a document made elsewhere, saved before its PDF: its number and ATCUD as printed. */
export type InvoiceRecordedDraftTable = InvoiceRecordedTable;

export interface InvoiceFileTable extends InvoiceMark {
  file_id: string;
}

export interface InvoiceIssueFailedTable extends InvoiceMark {
  message_identifier: string;
}

export interface InvoiceCanceledTable extends InvoiceMark {
  reason_text: string;
}

/** The invoice tables, in the schema their migrations were applied to. */
export interface InvoiceDatabase {
  invoice: InvoiceTable;
  invoice_invoice: InvoiceMark;
  invoice_invoice_receipt: InvoiceMark;
  invoice_receipt: InvoiceMark;
  invoice_credit_note: InvoiceMark;
  invoice_credit_note_of: InvoiceCreditNoteOfTable;
  invoice_receipt_of: InvoiceReceiptOfTable;
  invoice_line: InvoiceLineTable;
  invoice_draft: InvoiceDraftTable;
  invoice_invoice_express: InvoiceInvoiceExpressTable;
  invoice_moloni: InvoiceIssuedTable;
  invoice_memory: InvoiceIssuedTable;
  invoice_recorded: InvoiceRecordedTable;
  invoice_recorded_draft: InvoiceRecordedDraftTable;
  invoice_file: InvoiceFileTable;
  invoice_issue_failed: InvoiceIssueFailedTable;
  invoice_canceled: InvoiceCanceledTable;
  invoice_sent: InvoiceMark;
}
