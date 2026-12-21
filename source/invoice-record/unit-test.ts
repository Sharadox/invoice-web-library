import { afterAll, beforeAll, expect, test } from "vitest";
import { insertFile } from "@sharadox/file-web-library/file-record";
import { createMoney } from "@sharadox/money-web-library/money";
import { cancelInvoice } from "@sharadox/invoice-web-library/invoice-cancel";
import { planInvoice } from "@sharadox/invoice-web-library/invoice-plan";
import { recordInvoice } from "@sharadox/invoice-web-library/invoice-record";
import { createTestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database";
import { createTestInvoiceOptions } from "@sharadox/invoice-web-library/test-invoice-options";
import type { InvoiceRecording } from "@sharadox/invoice-web-library/invoice-record/type";
import type { TestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database/type";

let memory: TestInvoiceDatabase;
beforeAll(async () => {
  memory = await createTestInvoiceDatabase();
});
afterAll(() => memory.close());

const euros = (amount: number) => createMoney(amount, "EUR");
const CLIENT = "0193f1d2-0000-7000-8000-000000000001";
const pdf = async () =>
  (await insertFile(memory.files, { thing: "invoice", contentType: "application/pdf", byteSize: 1 })).fileId;
const recording = async (overrides: Partial<InvoiceRecording> = {}): Promise<InvoiceRecording> => ({
  kind: "invoice",
  customerPartyId: CLIENT,
  number: `FT 2027/${Math.random().toString().slice(2, 8)}`,
  atcud: "JJ37GTBF-14",
  issuedOn: "2027-03-29",
  total: euros(12300),
  tax: euros(2300),
  fileId: await pdf(),
  ...overrides,
});

test("a document made elsewhere is final at once, with its number, ATCUD, PDF and lines", async () => {
  const options = createTestInvoiceOptions(memory);
  const invoice = await recordInvoice(
    memory.database,
    await recording({
      number: " FR   2027/14 ",
      kind: "invoice-receipt",
      lines: [{ description: "Armchair", quantity: 1, unitAmount: euros(12300), taxRateBasisPoints: 2300 }],
    }),
    options,
  );
  expect(invoice).toMatchObject({
    kind: "invoice-receipt",
    state: "issued",
    origin: "recorded",
    providerIdentifier: "recorded",
    number: "FR 2027/14",
    atcud: "JJ37GTBF-14",
    externalId: null,
    total: euros(12300),
    tax: euros(2300),
  });
  expect(invoice.fileId).toBeTruthy();
  expect(invoice.lines).toHaveLength(1);
  expect(options.events).toEqual([{ type: "invoice-recorded", invoice }]);
  await expect(
    recordInvoice(memory.database, await recording({ number: "FR 2027/14" }), options),
  ).rejects.toMatchObject({ reason: "number-taken" });
  await expect(
    recordInvoice(memory.database, await recording({ fileId: invoice.fileId! }), options),
  ).rejects.toMatchObject({ reason: "file-in-use" });
});

test("credit notes and receipts of a recorded invoice take its client", async () => {
  const options = createTestInvoiceOptions(memory, { onEvent: undefined });
  const invoice = await recordInvoice(memory.database, await recording(), options);
  const note = await recordInvoice(
    memory.database,
    await recording({
      kind: "credit-note",
      customerPartyId: undefined,
      creditedInvoiceId: invoice.id,
      reason: "Returned",
      number: "NC 2027/1",
    }),
    options,
  );
  expect(note).toMatchObject({ customerPartyId: CLIENT, creditedInvoiceId: invoice.id });
  const receipt = await recordInvoice(
    memory.database,
    await recording({
      kind: "receipt",
      customerPartyId: undefined,
      paidInvoiceId: invoice.id,
      paymentMethod: "cash",
      number: "RG 2027/1",
      tax: euros(0),
    }),
    options,
  );
  expect(receipt).toMatchObject({ customerPartyId: CLIENT, paidInvoiceId: invoice.id });
  await expect(
    recordInvoice(
      memory.database,
      await recording({ kind: "credit-note", creditedInvoiceId: receipt.id, reason: "x" }),
      options,
    ),
  ).rejects.toMatchObject({ reason: "invoice-not-creditable" });
  await expect(
    recordInvoice(
      memory.database,
      await recording({ kind: "receipt", paidInvoiceId: note.id, paymentMethod: "cash" }),
      options,
    ),
  ).rejects.toMatchObject({ reason: "invoice-not-payable" });
  const draft = await planInvoice(
    memory.database,
    {
      kind: "invoice",
      customerPartyId: CLIENT,
      lines: [{ description: "x", quantity: 1, unitAmount: euros(1), taxRateBasisPoints: 0 }],
    },
    options,
  );
  await expect(
    recordInvoice(
      memory.database,
      await recording({ kind: "receipt", paidInvoiceId: draft, paymentMethod: "cash" }),
      options,
    ),
  ).rejects.toMatchObject({ reason: "invoice-draft" });
  await cancelInvoice(memory.database, { invoiceId: draft, reason: "x" }, options);
  await expect(
    recordInvoice(
      memory.database,
      await recording({ kind: "receipt", paidInvoiceId: draft, paymentMethod: "cash" }),
      options,
    ),
  ).rejects.toMatchObject({ reason: "invoice-canceled" });
  await expect(
    recordInvoice(memory.database, await recording({ kind: "receipt", paymentMethod: "cash" }), options),
  ).rejects.toMatchObject({ reason: "invoice-missing" });
  await expect(
    recordInvoice(memory.database, await recording({ customerPartyId: undefined }), options),
  ).rejects.toMatchObject({ reason: "invoice-missing" });
});

test("values that aren't ones are refused", async () => {
  const options = createTestInvoiceOptions(memory);
  const image = (await insertFile(memory.files, { thing: "invoice", contentType: "image/png", byteSize: 1 })).fileId;
  for (const [overrides, reason] of [
    [{ number: " " }, "number-invalid"],
    [{ number: "x".repeat(61) }, "number-invalid"],
    [{ atcud: "" }, "atcud-invalid"],
    [{ issuedOn: "2027-3-29" }, "date-invalid"],
    [{ issuedOn: "2027-13-40" }, "date-invalid"],
    [{ total: euros(0) }, "amount-invalid"],
    [{ total: createMoney(100, "USD") }, "amount-invalid"],
    [{ tax: createMoney(1, "USD") }, "amount-invalid"],
    [{ total: { amount: 1.5, currency: "EUR" } }, "amount-invalid"],
    [{ tax: { amount: 0.5, currency: "EUR" } }, "amount-invalid"],
    [{ tax: euros(-1) }, "amount-invalid"],
    [{ tax: euros(20000) }, "amount-invalid"],
    [{ lines: [{ description: "", quantity: 1, unitAmount: euros(1), taxRateBasisPoints: 0 }] }, "lines-invalid"],
    [{ kind: "credit-note", reason: " " }, "reason-invalid"],
    [{ kind: "receipt" }, "payment-method-invalid"],
    [{ fileId: "0193f1d2-0000-7000-8000-0000000000ff" }, "file-missing"],
    [{ fileId: image }, "file-not-pdf"],
  ] as const)
    await expect(
      recordInvoice(memory.database, await recording(overrides as never), options),
      reason,
    ).rejects.toMatchObject({ reason });
  await expect(
    recordInvoice(memory.database, await recording(), { ...options, files: undefined }),
  ).rejects.toMatchObject({ reason: "files-missing" });
});
