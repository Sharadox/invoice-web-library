import { sql } from "kysely";
import { expect, test } from "vitest";
import { createTestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database";

test("a database with the invoice and file tables, a storage and actors", async () => {
  const memory = await createTestInvoiceDatabase({ now: () => 0 });
  const actor = await memory.createActor();
  await sql`select set_config('platform.actor', ${actor}, false)`.execute(memory.database);
  const { rows } = await sql<{ created_by: string }>`
    insert into file_branch (identifier) values ('development') returning created_by`.execute(memory.database);
  expect(rows[0]!.created_by).toBe(actor);
  expect(await memory.database.selectFrom("file").selectAll().execute()).toEqual([]);
  expect(memory.files).toMatchObject({ branch: "development", area: "platform", fileStorage: memory.storage });
  await memory.close();
});
