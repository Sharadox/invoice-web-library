import { sql } from "kysely";
import { expect, test } from "vitest";
import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import { migrateInvoice } from "@sharadox/invoice-web-library/invoice-migrate";

test("migrates into the schema it is given, once, and leaves the search path as it was", async () => {
  const { database, close } = await createMemoryDatabase();
  await sql`create schema people; create table people.actor (id uuid primary key default uuidv7())`.execute(database);
  expect(await migrateInvoice(database, { schema: "shop", actorTable: "people.actor" })).toEqual([
    "0001-invoice",
    "0002-invoice-recorded-draft",
  ]);
  expect(await migrateInvoice(database, { schema: "shop", actorTable: "people.actor" })).toEqual([]);
  const { rows } = await sql<{ path: string }>`select current_setting('search_path') as path`.execute(database);
  expect(rows[0]!.path).not.toContain("shop");
  const tables = await sql<{ count: number }>`
    select count(*)::int as count from information_schema.tables where table_schema = 'shop' and table_name = 'invoice'`.execute(
    database,
  );
  expect(tables.rows[0]!.count).toBe(1);
  await close();
});
