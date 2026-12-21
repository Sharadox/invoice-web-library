/** Where the invoice tables go, and whom their audit columns name. */
export interface InvoiceMigrationOptions {
  /** The schema of the tables (`platform` by default). */
  schema?: string;
  /** The table of whoever acts, which the audit columns reference (`account.application_account` by default). */
  actorTable?: string;
}

/** A column naming a thing of another library, which an application composing both gives a foreign key. */
export interface InvoiceOutsideReference {
  table: string;
  column: string;
  /** The other library's table (`party`, file-web-library's `file`). */
  references: string;
  /** What the key does when the thing goes: `restrict`, as a legal document keeps its client and its PDF. */
  onDelete: "restrict";
}
