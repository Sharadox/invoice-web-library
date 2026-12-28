import { auditMigration } from "@sharadox/database-web-library/audit-migration";
import { createTypeCheck } from "@sharadox/database-web-library/type-check-create";
import { typeCountMigration } from "@sharadox/database-web-library/type-count-migration";
import { createTypeTable } from "@sharadox/database-web-library/type-table-create";
import type { Migration } from "@sharadox/database-web-library/migration/type";
import type {
  InvoiceMigrationOptions,
  InvoiceOutsideReference,
} from "@sharadox/invoice-web-library/invoice-migration/type";

/** The table that records which invoice migrations a database has applied, when they run on their own. */
export const INVOICE_MIGRATION_TABLE = "invoice_migration";

/** Each issuing provider's table: the document's id, number and ATCUD there. Adding a provider adds one. */
export const INVOICE_ISSUED_TABLES = {
  "invoice-express": "invoice_invoice_express",
  moloni: "invoice_moloni",
  memory: "invoice_memory",
} as const;

/** Every table the migrations make. */
export const INVOICE_TABLES = [
  "invoice",
  "invoice_invoice",
  "invoice_invoice_receipt",
  "invoice_receipt",
  "invoice_credit_note",
  "invoice_credit_note_of",
  "invoice_receipt_of",
  "invoice_line",
  "invoice_draft",
  "invoice_invoice_express",
  "invoice_moloni",
  "invoice_memory",
  "invoice_recorded",
  "invoice_recorded_draft",
  "invoice_file",
  "invoice_issue_failed",
  "invoice_canceled",
  "invoice_sent",
] as const;

/**
 * The columns naming another library's things by id, without a foreign key, so this library depends on no other
 * domain library's tables: an application composing them (the platform's link migrations) adds the keys, each
 * `RESTRICT` (a legal document keeps its client and its PDF for 10 years).
 */
export const INVOICE_OUTSIDE_REFERENCES: readonly InvoiceOutsideReference[] = [
  { table: "invoice", column: "customer_party_id", references: "party", onDelete: "restrict" },
  { table: "invoice_file", column: "file_id", references: "file", onDelete: "restrict" },
];

/** An id column, the same in every table. */
const ID = "id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7)";

/** A text a person or a provider gave, trimmed, from 1 to `maximum` characters. */
const typed = (column: string, maximum: number) =>
  `${column} text not null check (${column} = btrim(${column}) and char_length(${column}) between 1 and ${maximum})`;

/** A table of one invoice's own (unique per invoice), with more columns. */
const invoiceTable = (table: string, columns: string) => `
      create table ${table} (
        ${ID},
        invoice_id uuid not null unique references invoice (id) on delete cascade,
        ${columns}
      );
      select audit_columns('${table}');`;

/** An issuing provider's table. */
const issuedTable = (table: string, columns = "") =>
  invoiceTable(
    table,
    `${typed("external_id", 100)} unique, ${typed("number", 100)}, ${typed("atcud", 100)}${columns ? `, ${columns}` : ""}`,
  );

/**
 * The invoice tables, forward only, for a schema (the migrations run with it first in the search path), by the
 * workspace's Database rules: `invoice` (client, totals in minor units, date), its type (exactly one of
 * `invoice_invoice`, `invoice_invoice_receipt`, `invoice_receipt`, `invoice_credit_note`), what a credit note credits
 * (with why) and what a receipt pays (with how it was paid; `RESTRICT`), its lines, its origin (exactly one of `invoice_draft` with the provider
 * that issues it, each provider's table, `invoice_recorded`: a draft becomes issued by swapping its row in one
 * transaction), its PDF, its failed attempts, and the facts `invoice_canceled` and `invoice_sent`; then
 * `invoice_recorded_draft` (the number and ATCUD typed for a draft of a document made elsewhere, saved before its PDF).
 * The first
 * migration also writes the schema's audit and type-count functions (`create or replace`).
 *
 * @example
 * await migrate(connection, createInvoiceMigrations({ schema: "platform" }), { table: INVOICE_MIGRATION_TABLE });
 */
export function createInvoiceMigrations({
  schema = "platform",
  actorTable = "account.application_account",
}: InvoiceMigrationOptions = {}): Migration[] {
  return [
    {
      name: "0001-invoice",
      sql: `
      ${auditMigration({ schema, actorTable })}
      ${typeCountMigration(schema)}
      create table invoice (
        ${ID},
        customer_party_id uuid not null,
        total_amount bigint not null check (total_amount >= 0),
        tax_amount bigint not null check (tax_amount >= 0 and tax_amount <= total_amount),
        issued_on date not null
      );
      select audit_columns('invoice');
      create index invoice_customer_party_id on invoice (customer_party_id);
      create index invoice_issued_on on invoice (issued_on desc, id desc);
      ${createTypeTable("invoice_invoice", "invoice")}
      ${createTypeTable("invoice_invoice_receipt", "invoice")}
      ${createTypeTable("invoice_receipt", "invoice")}
      ${createTypeTable("invoice_credit_note", "invoice")}
      ${createTypeCheck("invoice", ["invoice_invoice", "invoice_invoice_receipt", "invoice_receipt", "invoice_credit_note"], "exactly-one")}
      ${invoiceTable("invoice_credit_note_of", `credited_invoice_id uuid not null references invoice (id) on delete restrict, ${typed("reason_text", 2000)}`)}
      create index invoice_credit_note_of_credited on invoice_credit_note_of (credited_invoice_id);
      ${invoiceTable("invoice_receipt_of", "paid_invoice_id uuid not null references invoice (id) on delete restrict, payment_method_identifier text not null check (payment_method_identifier ~ '^[a-z0-9]+(-[a-z0-9]+)*$')")}
      create index invoice_receipt_of_paid on invoice_receipt_of (paid_invoice_id);
      create table invoice_line (
        ${ID},
        invoice_id uuid not null references invoice (id) on delete cascade,
        position integer not null check (position >= 1),
        ${typed("description", 200)},
        quantity numeric(12, 3) not null check (quantity > 0),
        unit_amount bigint not null check (unit_amount >= 0),
        tax_rate_basis_points integer not null check (tax_rate_basis_points between 0 and 10000),
        unique (invoice_id, position)
      );
      select audit_columns('invoice_line');
      ${invoiceTable("invoice_draft", "provider_identifier text not null check (provider_identifier ~ '^[a-z0-9]+(-[a-z0-9]+)*$')")}
      ${issuedTable("invoice_invoice_express", typed("permalink_token", 200))}
      ${issuedTable("invoice_moloni")}
      ${issuedTable("invoice_memory")}
      ${invoiceTable("invoice_recorded", `${typed("number", 60)} unique, ${typed("atcud", 60)}`)}
      ${createTypeCheck("invoice", ["invoice_draft", "invoice_invoice_express", "invoice_moloni", "invoice_memory", "invoice_recorded"], "exactly-one", { name: "invoice_origin" })}
      ${invoiceTable("invoice_file", "file_id uuid not null unique")}
      create table invoice_issue_failed (
        ${ID},
        invoice_id uuid not null references invoice (id) on delete cascade,
        message_identifier text not null check (message_identifier ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
      );
      select audit_columns('invoice_issue_failed');
      create index invoice_issue_failed_invoice_id on invoice_issue_failed (invoice_id, created_at);
      ${invoiceTable("invoice_canceled", typed("reason_text", 2000))}
      ${createTypeTable("invoice_sent", "invoice")}`,
    },
    {
      // A draft of a document made elsewhere, saved before its PDF: the number and ATCUD as printed (a presence table:
      // the row exists only while such a draft does; recording it deletes the row).
      name: "0002-invoice-recorded-draft",
      sql: invoiceTable("invoice_recorded_draft", `${typed("number", 60)}, ${typed("atcud", 60)}`),
    },
  ];
}
