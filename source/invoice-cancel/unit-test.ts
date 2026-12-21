import { afterAll, beforeAll, expect, test } from "vitest";
import { insertFile } from "@sharadox/file-web-library/file-record";
import { createMoney } from "@sharadox/money-web-library/money";
import { cancelInvoice } from "@sharadox/invoice-web-library/invoice-cancel";
import { issueInvoice } from "@sharadox/invoice-web-library/invoice-issue";
import { planInvoice } from "@sharadox/invoice-web-library/invoice-plan";
import { recordInvoice } from "@sharadox/invoice-web-library/invoice-record";
import { createMemoryInvoicingProvider } from "@sharadox/invoice-web-library/memory-provider";
import { createTestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database";
import { createTestInvoiceOptions } from "@sharadox/invoice-web-library/test-invoice-options";
import type { TestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database/type";

let memory: TestInvoiceDatabase;
beforeAll(async () => {
  memory = await createTestInvoiceDatabase();
});
afterAll(() => memory.close());

const euros = (amount: number) => createMoney(amount, "EUR");
const CLIENT = "0193f1d2-0000-7000-8000-000000000001";
const plan = {
  kind: "invoice" as const,
  customerPartyId: CLIENT,
  lines: [{ description: "Armchair", quantity: 1, unitAmount: euros(12300), taxRateBasisPoints: 2300 }],
};

test("an issued document is canceled at its provider on its day, with why", async () => {
  const provider = createMemoryInvoicingProvider();
  const options = createTestInvoiceOptions(memory, { provider });
  const invoice = await issueInvoice(memory.database, plan, options);
  const canceled = await cancelInvoice(memory.database, { invoiceId: invoice.id, reason: " Wrong client. " }, options);
  expect(canceled).toMatchObject({ state: "canceled", canceledReason: "Wrong client." });
  expect(provider.documents.get(invoice.id)!.canceledReason).toBe("Wrong client.");
  expect(options.events.at(-1)).toEqual({ type: "invoice-canceled", invoice: canceled });
  await expect(
    cancelInvoice(memory.database, { invoiceId: invoice.id, reason: "Again" }, options),
  ).rejects.toMatchObject({
    reason: "invoice-canceled",
  });
});

test("later than its day, with documents depending on it, or at another provider, it is refused", async () => {
  const provider = createMemoryInvoicingProvider();
  const options = createTestInvoiceOptions(memory, { provider });
  const old = await issueInvoice(memory.database, { ...plan, issuedOn: "2027-03-28" }, options);
  await expect(cancelInvoice(memory.database, { invoiceId: old.id, reason: "Late" }, options)).rejects.toMatchObject({
    reason: "cancel-too-late",
  });
  const paid = await issueInvoice(memory.database, plan, options);
  const receipt = await issueInvoice(
    memory.database,
    { kind: "receipt", paidInvoiceId: paid.id, amount: euros(100), paymentMethod: "cash" },
    options,
  );
  await expect(cancelInvoice(memory.database, { invoiceId: paid.id, reason: "x" }, options)).rejects.toMatchObject({
    reason: "invoice-in-use",
  });
  await cancelInvoice(memory.database, { invoiceId: receipt.id, reason: "Refunded" }, options);
  const other = createMemoryInvoicingProvider();
  (other as { identifier: string }).identifier = "moloni";
  await expect(
    cancelInvoice(memory.database, { invoiceId: paid.id, reason: "x" }, { ...options, provider: other }),
  ).rejects.toMatchObject({
    reason: "provider-other",
  });
  const cannot = createMemoryInvoicingProvider({ capabilities: ["issue"] });
  const issued = await issueInvoice(memory.database, plan, { ...options, provider: cannot });
  await expect(
    cancelInvoice(memory.database, { invoiceId: issued.id, reason: "x" }, { ...options, provider: cannot }),
  ).rejects.toMatchObject({
    reason: "provider-unsupported",
  });
  provider.failNext("provider-refused");
  await expect(cancelInvoice(memory.database, { invoiceId: paid.id, reason: "x" }, options)).rejects.toMatchObject({
    reason: "provider-refused",
  });
  expect(
    (await cancelInvoice(memory.database, { invoiceId: paid.id, reason: "x" }, { ...options, onEvent: undefined }))
      .state,
  ).toBe("canceled");
});

test("a draft and a document made elsewhere are canceled here only, any day", async () => {
  const options = createTestInvoiceOptions(memory);
  const draft = await planInvoice(memory.database, plan, options);
  expect((await cancelInvoice(memory.database, { invoiceId: draft, reason: "Not needed" }, options)).state).toBe(
    "canceled",
  );
  const { fileId } = await insertFile(memory.files, { thing: "invoice", contentType: "application/pdf", byteSize: 1 });
  const recorded = await recordInvoice(
    memory.database,
    {
      kind: "invoice",
      customerPartyId: CLIENT,
      number: "FT 2026/1",
      atcud: "AB-1",
      issuedOn: "2026-01-02",
      total: euros(100),
      tax: euros(19),
      fileId,
    },
    options,
  );
  expect(
    (await cancelInvoice(memory.database, { invoiceId: recorded.id, reason: "Annulled in Sage" }, options)).state,
  ).toBe("canceled");
});

test("a reason is needed, and the document", async () => {
  const options = createTestInvoiceOptions(memory);
  for (const reason of ["  ", "x".repeat(2001)])
    await expect(cancelInvoice(memory.database, { invoiceId: CLIENT, reason }, options)).rejects.toMatchObject({
      reason: "reason-invalid",
    });
  await expect(cancelInvoice(memory.database, { invoiceId: CLIENT, reason: "x" }, options)).rejects.toMatchObject({
    reason: "invoice-missing",
  });
});
