import { afterAll, beforeAll, expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { issueInvoice } from "@sharadox/invoice-web-library/invoice-issue";
import { readInvoicePdf } from "@sharadox/invoice-web-library/invoice-pdf-read";
import { planInvoice } from "@sharadox/invoice-web-library/invoice-plan";
import { createMemoryInvoicingProvider } from "@sharadox/invoice-web-library/memory-provider";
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

test("the provider's PDF is fetched once it is made, stored as a file, and read from there afterwards", async () => {
  const provider = createMemoryInvoicingProvider({ pdfPending: 1 });
  const options = createTestInvoiceOptions(memory, { provider });
  const invoice = await issueInvoice(memory.database, plan, options);
  await expect(readInvoicePdf(memory.database, invoice.id, options)).rejects.toMatchObject({ reason: "pdf-pending" });
  const { fileId } = await readInvoicePdf(memory.database, invoice.id, options);
  const [key] = [...memory.storage.objects.keys()];
  expect(key).toBe(`development/platform/invoice/${fileId}.pdf`);
  provider.failNext("provider-unavailable");
  expect(await readInvoicePdf(memory.database, invoice.id, options)).toEqual({ fileId });
});

test("drafts, missing documents, other providers, no storage and providers without PDFs are refused", async () => {
  const provider = createMemoryInvoicingProvider();
  const options = createTestInvoiceOptions(memory, { provider });
  const draft = await planInvoice(memory.database, plan, options);
  await expect(readInvoicePdf(memory.database, draft, options)).rejects.toMatchObject({ reason: "invoice-draft" });
  await expect(readInvoicePdf(memory.database, "x", options)).rejects.toMatchObject({ reason: "invoice-missing" });
  const invoice = await issueInvoice(memory.database, plan, options);
  await expect(readInvoicePdf(memory.database, invoice.id, { ...options, files: undefined })).rejects.toMatchObject({
    reason: "files-missing",
  });
  const other = createMemoryInvoicingProvider();
  (other as { identifier: string }).identifier = "moloni";
  await expect(readInvoicePdf(memory.database, invoice.id, { ...options, provider: other })).rejects.toMatchObject({
    reason: "provider-other",
  });
  const cannot = createMemoryInvoicingProvider({ capabilities: ["issue"] });
  const issued = await issueInvoice(memory.database, plan, { ...options, provider: cannot });
  await expect(readInvoicePdf(memory.database, issued.id, { ...options, provider: cannot })).rejects.toMatchObject({
    reason: "provider-unsupported",
  });
  provider.failNext("provider-missing");
  await expect(readInvoicePdf(memory.database, invoice.id, options)).rejects.toMatchObject({
    reason: "provider-missing",
  });
});
