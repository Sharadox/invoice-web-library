import { sql } from "kysely";
import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import { migrate } from "@sharadox/database-web-library/migration";
import { FILE_MIGRATIONS } from "@sharadox/file-web-library/file-migration";
import { createMemoryFileStorage } from "@sharadox/file-web-library/memory-file-storage";
import { migrateInvoice } from "@sharadox/invoice-web-library/invoice-migrate";
import type {
  InvoiceFileDatabase,
  TestInvoiceDatabase,
} from "@sharadox/invoice-web-library/test-invoice-database/type";

/**
 * A Postgres in memory (PGlite) with the invoice tables migrated into `platform`, file-web-library's tables beside
 * them (for the PDFs), the connection looking there first, a memory storage, and a stand-in for the account system's
 * `account.application_account`: for this library's tests, and for any application's tests of invoices. Needs
 * `@electric-sql/pglite`.
 *
 * @example
 * const memory = await createTestInvoiceDatabase();
 * const invoice = await recordInvoice(memory.database, input, memory.files);
 * await memory.close();
 */
export async function createTestInvoiceDatabase({ now }: { now?: () => number } = {}): Promise<TestInvoiceDatabase> {
  const memory = await createMemoryDatabase<InvoiceFileDatabase>();
  const { database } = memory;
  await sql`create schema account;
    create table account.application_account (id uuid primary key default uuidv7())`.execute(database);
  await migrateInvoice(database);
  await sql`select set_config('search_path', 'platform, public', false)`.execute(database);
  await migrate(database, [...FILE_MIGRATIONS], { table: "file_migration" });
  const storage = createMemoryFileStorage({ now });
  return {
    ...memory,
    storage,
    files: { database, fileStorage: storage, branch: "development", area: "platform" },
    createActor: async () => {
      const { rows } = await sql<{
        id: string;
      }>`insert into account.application_account default values returning id`.execute(database);
      return rows[0]!.id;
    },
  };
}
