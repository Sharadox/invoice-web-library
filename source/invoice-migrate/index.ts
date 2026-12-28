import { sql, type Kysely } from "kysely";
import { checkIdentifier } from "@sharadox/database-web-library/identifier";
import { migrate } from "@sharadox/database-web-library/migration";
import { createInvoiceMigrations, INVOICE_MIGRATION_TABLE } from "@sharadox/invoice-web-library/invoice-migration";
import type { InvoiceMigrationOptions } from "@sharadox/invoice-web-library/invoice-migration/type";

/**
 * Creates or updates the invoice tables on their own, in their schema (`platform` by default, made when missing),
 * recorded in `invoice_migration`, then puts the connection's search path back. Returns the names applied. An
 * application composing several libraries (platform-web-library's `migratePlatform`) applies
 * `createInvoiceMigrations` itself instead.
 *
 * @example
 * await migrateInvoice(database, { schema: "platform" });
 */
export async function migrateInvoice<Schema>(
  database: Kysely<Schema>,
  options: InvoiceMigrationOptions = {},
): Promise<string[]> {
  const schema = checkIdentifier(options.schema ?? "platform", "schema");
  return database.connection().execute(async (connection) => {
    const { rows } = await sql<{ path: string }>`select current_setting('search_path') as path`.execute(connection);
    try {
      await sql`create schema if not exists ${sql.id(schema)}`.execute(connection);
      await sql`select set_config('search_path', ${`${schema}, public`}, false)`.execute(connection);
      return await migrate(connection, createInvoiceMigrations({ ...options, schema }), {
        table: INVOICE_MIGRATION_TABLE,
      });
    } finally {
      await sql`select set_config('search_path', ${rows[0]!.path}, false)`.execute(connection);
    }
  });
}
