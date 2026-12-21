import { expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { createMemoryInvoicingProvider } from "@sharadox/invoice-web-library/memory-provider";
import type { ProviderDocument } from "@sharadox/invoice-web-library/invoicing-provider/type";

const euros = (amount: number) => createMoney(amount, "EUR");
const DOCUMENT: ProviderDocument = {
  invoiceId: "a",
  customer: { code: "c", name: "Ana" },
  lines: [{ description: "Cushions", quantity: "3", unitAmount: euros(3333), taxRateBasisPoints: 2300 }],
  issuedOn: "2027-03-29",
  pricesIncludeTax: false,
  currency: "EUR",
};

test("issues each document once, numbered, with totals from money-web-library", async () => {
  const provider = createMemoryInvoicingProvider();
  const invoice = await provider.issueInvoice(DOCUMENT);
  expect(invoice).toEqual({
    externalId: "a",
    number: "FT M/1",
    atcud: "MEMORY-1",
    total: euros(12299),
    tax: euros(2300),
  });
  expect(await provider.issueInvoice(DOCUMENT)).toEqual(invoice);
  const receipt = await provider.issueInvoiceReceipt({ ...DOCUMENT, invoiceId: "b", pricesIncludeTax: true });
  expect(receipt).toMatchObject({ number: "FR M/2", total: euros(9999), tax: euros(1870) });
  const note = await provider.issueCreditNote({
    ...DOCUMENT,
    invoiceId: "c",
    credited: { kind: "invoice", externalId: "a" },
    reason: "Returned",
  });
  expect(note.number).toBe("NC M/3");
  expect(
    await provider.issueCreditNote({
      ...DOCUMENT,
      invoiceId: "c",
      credited: { kind: "invoice", externalId: "a" },
      reason: "x",
    }),
  ).toEqual(note);
  await provider.issueCreditNote({ ...DOCUMENT, invoiceId: "d", credited: { number: "FT 2026/1" }, reason: "x" });
  const paid = await provider.issueReceipt({
    invoiceId: "e",
    customer: DOCUMENT.customer,
    paid: { kind: "invoice", externalId: "a" },
    amount: euros(500),
    paidOn: "2027-03-30",
    method: "card",
  });
  expect(paid).toEqual({ externalId: "e", number: "RG M/5", atcud: "MEMORY-5", total: euros(500), tax: euros(0) });
  expect(
    await provider.issueReceipt({
      invoiceId: "e",
      customer: DOCUMENT.customer,
      paid: { kind: "invoice", externalId: "a" },
      amount: euros(500),
      paidOn: "2027-03-30",
      method: "card",
    }),
  ).toEqual(paid);
  await expect(
    provider.issueReceipt({
      invoiceId: "f",
      customer: DOCUMENT.customer,
      paid: { kind: "invoice", externalId: "9" },
      amount: euros(1),
      paidOn: "2027-03-30",
      method: "card",
    }),
  ).rejects.toMatchObject({ identifier: "provider-missing" });
  await expect(
    provider.issueCreditNote({
      ...DOCUMENT,
      invoiceId: "g",
      credited: { kind: "invoice", externalId: "9" },
      reason: "x",
    }),
  ).rejects.toMatchObject({ identifier: "provider-missing" });
  expect(provider.documents.get("a")).toMatchObject({
    kind: "invoice",
    invoiceId: "a",
    canceledReason: null,
    sent: [],
  });
});

test("PDFs (once made), cancellations, emails and the SAF-T", async () => {
  const provider = createMemoryInvoicingProvider({ pdfPending: 1 });
  const { externalId } = await provider.issueInvoice(DOCUMENT);
  const reference = { kind: "invoice" as const, externalId };
  expect(await provider.readPdf(reference)).toBeNull();
  expect(new TextDecoder().decode((await provider.readPdf(reference))!.slice(0, 5))).toBe("%PDF-");
  await provider.send(reference, { to: "ana@example.com" });
  expect(provider.documents.get("a")!.sent).toEqual(["ana@example.com"]);
  await provider.cancel(reference, "Mistake");
  expect(provider.documents.get("a")!.canceledReason).toBe("Mistake");
  await expect(provider.cancel(reference, "Again")).rejects.toMatchObject({ identifier: "provider-conflict" });
  await expect(provider.readPdf({ kind: "invoice", externalId: "9" })).rejects.toMatchObject({
    identifier: "provider-missing",
  });
  expect(await provider.exportSaft({ year: 2027, month: 3 })).toEqual({
    status: "ready",
    url: "https://memory.invalid/saft/2027-3.xml",
  });
});

test("fails when told to, and can be told it can't do some things", async () => {
  const provider = createMemoryInvoicingProvider({ capabilities: ["issue"] });
  provider.failNext("provider-unavailable");
  await expect(provider.issueInvoice(DOCUMENT)).rejects.toMatchObject({ identifier: "provider-unavailable" });
  await provider.issueInvoice(DOCUMENT);
  await expect(provider.send({ kind: "invoice", externalId: "1" }, { to: "a@example.com" })).rejects.toMatchObject({
    identifier: "provider-unsupported",
  });
  expect(provider.capabilities).toEqual(["issue"]);
});
