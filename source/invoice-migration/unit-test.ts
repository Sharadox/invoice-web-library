import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createInvoiceMigrations,
  INVOICE_ISSUED_TABLES,
  INVOICE_MIGRATION_TABLE,
  INVOICE_OUTSIDE_REFERENCES,
  INVOICE_TABLES,
} from "@sharadox/invoice-web-library/invoice-migration";
import { createTestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database";
import type { TestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database/type";

let memory: TestInvoiceDatabase;
beforeAll(async () => {
  memory = await createTestInvoiceDatabase();
});
afterAll(() => memory.close());

const PARTY = "0193f1d2-0000-7000-8000-000000000001";

test("the migrations are named, forward only, and record themselves in invoice_migration", () => {
  expect(createInvoiceMigrations().map(({ name }) => name)).toEqual(["0001-invoice", "0002-invoice-recorded-draft"]);
  expect(INVOICE_MIGRATION_TABLE).toBe("invoice_migration");
  expect(createInvoiceMigrations({ schema: "shop", actorTable: "people.actor" })[0]!.sql).toContain("people.actor");
});

test("every table it lists exists, with the audit columns", async () => {
  const { rows } = await sql<{ table_name: string; columns: string[] }>`
    select table_name, array_agg(column_name::text) as columns from information_schema.columns
    where table_schema = 'platform' group by table_name`.execute(memory.database);
  const tables = new Map(rows.map(({ table_name, columns }) => [table_name, columns]));
  for (const table of INVOICE_TABLES) {
    expect(tables.get(table), table).toEqual(
      expect.arrayContaining(["id", "created_at", "created_by", "last_updated_at", "last_updated_by"]),
    );
  }
  for (const reference of INVOICE_OUTSIDE_REFERENCES) expect(tables.get(reference.table)).toContain(reference.column);
  for (const table of Object.values(INVOICE_ISSUED_TABLES)) expect(INVOICE_TABLES).toContain(table);
});

/** Inserts an invoice with the given type and origin tables in one transaction. */
const insert = (types: string[], origins: string[]) =>
  memory.database.transaction().execute(async (transaction) => {
    const { rows } = await sql<{ id: string }>`
      insert into invoice (customer_party_id, total_amount, tax_amount, issued_on)
      values (${PARTY}, 12300, 2300, '2027-03-29') returning id`.execute(transaction);
    const id = rows[0]!.id;
    for (const type of types)
      await sql`insert into ${sql.table(type)} (invoice_id) values (${id})`.execute(transaction);
    for (const origin of origins) {
      if (origin === "invoice_draft")
        await sql`insert into invoice_draft (invoice_id, provider_identifier) values (${id}, 'memory')`.execute(
          transaction,
        );
      else if (origin === "invoice_recorded")
        await sql`insert into invoice_recorded (invoice_id, number, atcud) values (${id}, ${`FT ${id}`}, 'N/D')`.execute(
          transaction,
        );
      else
        await sql`insert into ${sql.table(origin)} (invoice_id, external_id, number, atcud) values (${id}, ${id}, ${`FT ${id}`}, 'N/D')`.execute(
          transaction,
        );
    }
    return id;
  });

test("a document has exactly one type and exactly one origin, checked at commit", async () => {
  await expect(insert(["invoice_invoice"], ["invoice_draft"])).resolves.toBeTruthy();
  await expect(insert([], ["invoice_draft"])).rejects.toMatchObject({ code: "23514" });
  await expect(insert(["invoice_invoice", "invoice_receipt"], ["invoice_draft"])).rejects.toMatchObject({
    code: "23514",
  });
  await expect(insert(["invoice_invoice"], [])).rejects.toMatchObject({ code: "23514" });
  await expect(insert(["invoice_invoice"], ["invoice_draft", "invoice_memory"])).rejects.toMatchObject({
    code: "23514",
  });
  await expect(insert(["invoice_credit_note"], ["invoice_recorded"])).resolves.toBeTruthy();
});

test("amounts are never negative, nor the tax above the total", async () => {
  await expect(
    sql`insert into invoice (customer_party_id, total_amount, tax_amount, issued_on) values (${PARTY}, 100, 200, '2027-03-29')`.execute(
      memory.database,
    ),
  ).rejects.toMatchObject({ code: "23514" });
  await expect(
    sql`insert into invoice (customer_party_id, total_amount, tax_amount, issued_on) values (${PARTY}, -1, 0, '2027-03-29')`.execute(
      memory.database,
    ),
  ).rejects.toMatchObject({ code: "23514" });
});

test("a document something depends on can't be deleted", async () => {
  const credited = await insert(["invoice_invoice"], ["invoice_memory"]);
  const note = await insert(["invoice_credit_note"], ["invoice_memory"]);
  await sql`insert into invoice_credit_note_of (invoice_id, credited_invoice_id, reason_text) values (${note}, ${credited}, 'Returned')`.execute(
    memory.database,
  );
  await expect(sql`delete from invoice where id = ${credited}`.execute(memory.database)).rejects.toMatchObject({
    code: "23001",
  });
});
