import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { cancelInvoice } from "@sharadox/invoice-web-library/invoice-cancel";
import { issueInvoice } from "@sharadox/invoice-web-library/invoice-issue";
import { planInvoice } from "@sharadox/invoice-web-library/invoice-plan";
import { sendInvoice } from "@sharadox/invoice-web-library/invoice-send";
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
  kind: "invoice-receipt" as const,
  customerPartyId: "0193f1d2-0000-7000-8000-000000000001",
  lines: [{ description: "Armchair", quantity: 1, unitAmount: createMoney(12300, "EUR"), taxRateBasisPoints: 2300 }],
};

test("the provider that issued it emails it; sending again is allowed, and recorded once", async () => {
  const provider = createMemoryInvoicingProvider();
  const options = createTestInvoiceOptions(memory, { provider });
  const invoice = await issueInvoice(memory.database, plan, options);
  const sent = await sendInvoice(
    memory.database,
    { invoiceId: invoice.id, to: "ana@example.com", subject: "Invoice" },
    options,
  );
  expect(sent.state).toBe("sent");
  await sendInvoice(
    memory.database,
    { invoiceId: invoice.id, to: "ana@example.com" },
    { ...options, onEvent: undefined },
  );
  expect(provider.documents.get(invoice.id)!.sent).toEqual(["ana@example.com", "ana@example.com"]);
  expect(options.events.at(-1)).toEqual({ type: "invoice-sent", invoice: sent });
});

test("a provider that can't email leaves it to the application, or refuses", async () => {
  const provider = createMemoryInvoicingProvider({ capabilities: ["issue"] });
  const deliver = vi.fn(async () => undefined);
  const options = createTestInvoiceOptions(memory, { provider, deliver });
  const invoice = await issueInvoice(memory.database, plan, options);
  await sendInvoice(memory.database, { invoiceId: invoice.id, to: "ana@example.com" }, options);
  expect(deliver).toHaveBeenCalledWith(expect.objectContaining({ id: invoice.id }), { to: "ana@example.com" });
  await expect(
    sendInvoice(memory.database, { invoiceId: invoice.id, to: "ana@example.com" }, { ...options, deliver: undefined }),
  ).rejects.toMatchObject({ reason: "provider-unsupported" });
  const failing = createMemoryInvoicingProvider();
  const issued = await issueInvoice(memory.database, plan, { ...options, provider: failing });
  failing.failNext("provider-refused");
  await expect(
    sendInvoice(memory.database, { invoiceId: issued.id, to: "ana@example.com" }, { ...options, provider: failing }),
  ).rejects.toMatchObject({
    reason: "provider-refused",
  });
});

test("drafts, canceled and missing documents, and wrong addresses, are refused", async () => {
  const options = createTestInvoiceOptions(memory);
  const draft = await planInvoice(memory.database, plan, options);
  await expect(
    sendInvoice(memory.database, { invoiceId: draft, to: "ana@example.com" }, options),
  ).rejects.toMatchObject({ reason: "invoice-draft" });
  await cancelInvoice(memory.database, { invoiceId: draft, reason: "x" }, options);
  await expect(
    sendInvoice(memory.database, { invoiceId: draft, to: "ana@example.com" }, options),
  ).rejects.toMatchObject({ reason: "invoice-canceled" });
  await expect(sendInvoice(memory.database, { invoiceId: "x", to: "ana@example.com" }, options)).rejects.toMatchObject({
    reason: "invoice-missing",
  });
  for (const to of ["ana", "ana@example", `${"a".repeat(250)}@example.com`])
    await expect(sendInvoice(memory.database, { invoiceId: draft, to }, options)).rejects.toMatchObject({
      reason: "email-invalid",
    });
});
