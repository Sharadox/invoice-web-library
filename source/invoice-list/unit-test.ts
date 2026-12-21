import { afterAll, beforeAll, expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { issueInvoice } from "@sharadox/invoice-web-library/invoice-issue";
import { listInvoices } from "@sharadox/invoice-web-library/invoice-list";
import { planInvoice } from "@sharadox/invoice-web-library/invoice-plan";
import { readInvoice } from "@sharadox/invoice-web-library/invoice-read";
import { createTestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database";
import { createTestInvoiceOptions } from "@sharadox/invoice-web-library/test-invoice-options";
import type { TestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database/type";

let memory: TestInvoiceDatabase;
const ANA = "0193f1d2-0000-7000-8000-000000000001";
const RUI = "0193f1d2-0000-7000-8000-000000000002";
const lines = [
  { description: "Armchair", quantity: 1, unitAmount: createMoney(12300, "EUR"), taxRateBasisPoints: 2300 },
];
let ids: Record<string, string>;

beforeAll(async () => {
  memory = await createTestInvoiceDatabase();
  const options = createTestInvoiceOptions(memory);
  ids = {
    march: (
      await issueInvoice(
        memory.database,
        { kind: "invoice", customerPartyId: ANA, lines, issuedOn: "2027-03-01" },
        options,
      )
    ).id,
    april: (
      await issueInvoice(
        memory.database,
        { kind: "invoice-receipt", customerPartyId: RUI, lines, issuedOn: "2027-04-01" },
        options,
      )
    ).id,
    draft: await planInvoice(
      memory.database,
      { kind: "invoice", customerPartyId: ANA, lines, issuedOn: "2027-03-15" },
      options,
    ),
  };
});
afterAll(() => memory.close());

test("newest first, a page at a time", async () => {
  const first = await listInvoices(memory.database, { limit: 2 }, "EUR");
  expect(first.items.map(({ id }) => id)).toEqual([ids.april, ids.draft]);
  const second = await listInvoices(memory.database, { limit: 2, cursor: first.nextCursor }, "EUR");
  expect(second).toEqual({
    items: [expect.objectContaining({ id: ids.march, kind: "invoice", state: "issued" })],
    nextCursor: null,
  });
});

test("of a client, kinds, states, dates, or a number", async () => {
  const ofIds = async (input: Parameters<typeof listInvoices>[1]) =>
    (await listInvoices(memory.database, input, "EUR")).items.map(({ id }) => id);
  expect(await ofIds({ customerPartyId: ANA })).toEqual([ids.draft, ids.march]);
  expect(await ofIds({ kinds: ["invoice-receipt"] })).toEqual([ids.april]);
  expect(await ofIds({ states: ["draft"] })).toEqual([ids.draft]);
  expect(await ofIds({ from: "2027-03-10", to: "2027-03-31" })).toEqual([ids.draft]);
  expect(await ofIds({ search: " FR M " })).toEqual([ids.april]);
  expect(await ofIds({ search: "100%" })).toEqual([]);
  expect(await ofIds({ kinds: [], states: [], search: " " })).toHaveLength(3);
});

test("reading one: its lines, or nothing for an id that isn't one", async () => {
  expect((await readInvoice(memory.database, ids.march!, "EUR"))!.lines).toHaveLength(1);
  expect(await readInvoice(memory.database, "not-an-id", "EUR")).toBeNull();
  expect(await readInvoice(memory.database, "0193f1d2-0000-7000-8000-0000000000ff", "EUR")).toBeNull();
});
