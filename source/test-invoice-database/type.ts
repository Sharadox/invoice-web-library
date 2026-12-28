import type { FileDatabase } from "@sharadox/file-web-library/file-database/type";
import type { FileServer } from "@sharadox/file-web-library/file-server/type";
import type { MemoryFileStorage } from "@sharadox/file-web-library/memory-file-storage/type";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { InvoiceDatabase } from "@sharadox/invoice-web-library/invoice-database/type";

/** The invoice tables and file-web-library's, in one schema. */
export type InvoiceFileDatabase = InvoiceDatabase & FileDatabase;

/** A migrated invoice database in memory, with file-web-library's tables, a memory storage and a stand-in for the account system's actors. */
export interface TestInvoiceDatabase extends MemoryDatabase<InvoiceFileDatabase> {
  /** The files' side: this database, a memory storage, branch `development`, area `platform`. */
  files: FileServer<InvoiceFileDatabase>;
  storage: MemoryFileStorage;
  /** Adds a row to the stand-in `account.application_account` (whoever acts, for the audit columns), returning its id. */
  createActor: () => Promise<string>;
}
