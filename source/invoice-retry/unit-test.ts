import { afterAll, beforeAll, expect, test } from "vitest";
import { insertFile } from "@sharadox/file-web-library/file-record";
import { createMoney } from "@sharadox/money-web-library/money";
import { cancelInvoice } from "@sharadox/invoice-web-library/invoice-cancel";
import { planInvoice } from "@sharadox/invoice-web-library/invoice-plan";
import { recordInvoice } from "@sharadox/invoice-web-library/invoice-record";
import { retryDraftInvoices } from "@sharadox/invoice-web-library/invoice-retry";
import { createMemoryInvoicingProvider } from "@sharadox/invoice-web-library/memory-provider";
import { createRecordedInvoicingProvider } from "@sharadox/invoice-web-library/recorded-provider";
import { createTestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database";
import { createTestInvoiceOptions } from "@sharadox/invoice-web-library/test-invoice-options";
import type { TestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database/type";

let memory: TestInvoiceDatabase;
beforeAll(async () => {
  memory = await createTestInvoiceDatabase();
});
afterAll(() => memory.close());

const plan = {
  kind: "invoice" as const,
  customerPartyId: "0193f1d2-0000-7000-8000-000000000001",
  lines: [{ description: "Armchair", quantity: 1, unitAmount: createMoney(12300, "EUR"), taxRateBasisPoints: 2300 }],
};

test("issues this provider's drafts, oldest first, skipping canceled ones and other providers'", async () => {
  const provider = createMemoryInvoicingProvider();
  const options = createTestInvoiceOptions(memory, { provider });
  const first = await planInvoice(memory.database, plan, options);
  const second = await planInvoice(memory.database, plan, options);
  const canceled = await planInvoice(memory.database, plan, options);
  await cancelInvoice(memory.database, { invoiceId: canceled, reason: "Mistake" }, options);
  const other = createMemoryInvoicingProvider();
  (other as { identifier: string }).identifier = "moloni";
  await planInvoice(memory.database, plan, { ...options, provider: other });
  provider.failNext("provider-unavailable");
  expect(await retryDraftInvoices(memory.database, options)).toEqual({ issued: 1, failed: 1 });
  expect(provider.documents.has(first)).toBe(false);
  expect(provider.documents.get(second)!.number).toBe("FT M/1");
  expect(await retryDraftInvoices(memory.database, options, { limit: 10 })).toEqual({ issued: 1, failed: 0 });
  expect(await retryDraftInvoices(memory.database, options)).toEqual({ issued: 0, failed: 0 });
});

test("a provider that can't issue tries nothing; one that can takes its drafts too, but not its receipts", async () => {
  const recordedOptions = createTestInvoiceOptions(memory, { provider: createRecordedInvoicingProvider() });
  const queued = await planInvoice(memory.database, plan, recordedOptions);
  const { fileId } = await insertFile(memory.files, { thing: "invoice", contentType: "application/pdf", byteSize: 1 });
  const madeElsewhere = await recordInvoice(
    memory.database,
    {
      ...plan,
      number: "FT 2027/901",
      atcud: "AB-901",
      issuedOn: "2027-03-01",
      total: createMoney(100, "EUR"),
      tax: createMoney(0, "EUR"),
      fileId,
    },
    recordedOptions,
  );
  await planInvoice(
    memory.database,
    { kind: "receipt", paidInvoiceId: madeElsewhere.id, amount: createMoney(100, "EUR"), paymentMethod: "card" },
    recordedOptions,
  );
  expect(await retryDraftInvoices(memory.database, recordedOptions)).toEqual({ issued: 0, failed: 0 });
  expect(recordedOptions.events.map(({ type }) => type)).toEqual(["invoice-recorded"]);
  const provider = createMemoryInvoicingProvider();
  const options = createTestInvoiceOptions(memory, { provider });
  expect(await retryDraftInvoices(memory.database, options)).toEqual({ issued: 1, failed: 0 });
  expect(provider.documents.has(queued)).toBe(true);
  expect(await retryDraftInvoices(memory.database, options)).toEqual({ issued: 0, failed: 0 });
});
