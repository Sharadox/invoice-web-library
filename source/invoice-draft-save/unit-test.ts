import { afterAll, beforeAll, expect, test } from "vitest";
import { insertFile } from "@sharadox/file-web-library/file-record";
import { createMoney } from "@sharadox/money-web-library/money";
import { cancelInvoice } from "@sharadox/invoice-web-library/invoice-cancel";
import { saveInvoiceDraft } from "@sharadox/invoice-web-library/invoice-draft-save";
import { issueDraftInvoice } from "@sharadox/invoice-web-library/invoice-issue";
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

const euros = (amount: number) => createMoney(amount, "EUR");
const CLIENT = "0193f1d2-0000-7000-8000-000000000001";
const figures = {
  number: " FR 2027/14 ",
  atcud: "JJ37GTBF-14",
  issuedOn: "2027-03-29",
  total: euros(12300),
  tax: euros(2300),
};
const pdf = async () =>
  (await insertFile(memory.files, { thing: "invoice", contentType: "application/pdf", byteSize: 1 })).fileId;

test("a document made elsewhere is saved as a draft without its PDF, then recorded once the PDF is there", async () => {
  const options = createTestInvoiceOptions(memory, { provider: createRecordedInvoicingProvider() });
  const draft = await saveInvoiceDraft(
    memory.database,
    { kind: "invoice-receipt", customerPartyId: CLIENT, ...figures },
    options,
  );
  expect(draft).toMatchObject({
    kind: "invoice-receipt",
    state: "draft",
    origin: "draft",
    providerIdentifier: "recorded",
    customerPartyId: CLIENT,
    number: null,
    atcud: null,
    fileId: null,
    issuedOn: "2027-03-29",
    total: euros(12300),
    tax: euros(2300),
    recordedDraft: { number: "FR 2027/14", atcud: "JJ37GTBF-14" },
  });
  const changed = await saveInvoiceDraft(
    memory.database,
    { draftInvoiceId: draft.id, ...figures, number: "FR 2027/15", total: euros(12400) },
    options,
  );
  expect(changed).toMatchObject({
    id: draft.id,
    state: "draft",
    total: euros(12400),
    recordedDraft: { number: "FR 2027/15", atcud: "JJ37GTBF-14" },
  });
  const fileId = await pdf();
  const recorded = await recordInvoice(
    memory.database,
    { draftInvoiceId: draft.id, ...figures, number: "FR 2027/15", fileId },
    options,
  );
  expect(recorded).toMatchObject({
    id: draft.id,
    state: "issued",
    origin: "recorded",
    number: "FR 2027/15",
    fileId,
    recordedDraft: null,
  });
  expect(options.events.map(({ type }) => type)).toEqual(["invoice-recorded"]);
});

test("a queued draft (To Invoice) keeps its figures too; drafts that aren't, and wrong figures, are refused", async () => {
  const options = createTestInvoiceOptions(memory, { provider: createRecordedInvoicingProvider() });
  const lines = [{ description: "Armchair", quantity: 1, unitAmount: euros(12300), taxRateBasisPoints: 2300 }];
  const queued = await planInvoice(memory.database, { kind: "invoice", customerPartyId: CLIENT, lines }, options);
  const saved = await saveInvoiceDraft(
    memory.database,
    { draftInvoiceId: queued, ...figures, number: "FT 2027/30" },
    options,
  );
  expect(saved).toMatchObject({ id: queued, kind: "invoice", recordedDraft: { number: "FT 2027/30" } });
  expect(saved.lines).toHaveLength(1);
  await expect(
    saveInvoiceDraft(memory.database, { draftInvoiceId: queued, ...figures, number: " " }, options),
  ).rejects.toMatchObject({ reason: "number-invalid" });
  await expect(
    saveInvoiceDraft(
      memory.database,
      { kind: "invoice", customerPartyId: CLIENT, ...figures, tax: euros(-1) },
      options,
    ),
  ).rejects.toMatchObject({ reason: "amount-invalid" });
  await expect(
    saveInvoiceDraft(memory.database, { draftInvoiceId: "0193f1d2-0000-7000-8000-0000000000ff", ...figures }, options),
  ).rejects.toMatchObject({ reason: "invoice-missing" });
  const recorded = await recordInvoice(
    memory.database,
    { kind: "invoice", customerPartyId: CLIENT, ...figures, number: "FT 2027/31", fileId: await pdf() },
    options,
  );
  await expect(
    saveInvoiceDraft(memory.database, { draftInvoiceId: recorded.id, ...figures }, options),
  ).rejects.toMatchObject({ reason: "invoice-not-draft" });
  await cancelInvoice(memory.database, { invoiceId: queued, reason: "Mistake" }, options);
  await expect(
    saveInvoiceDraft(memory.database, { draftInvoiceId: queued, ...figures }, options),
  ).rejects.toMatchObject({ reason: "invoice-canceled" });
});

test("an issuing provider set up later never issues a draft saved from a document made elsewhere", async () => {
  const recordedOptions = createTestInvoiceOptions(memory, { provider: createRecordedInvoicingProvider() });
  const draft = await saveInvoiceDraft(
    memory.database,
    { kind: "invoice", customerPartyId: CLIENT, ...figures, number: "FT 2027/40" },
    recordedOptions,
  );
  const provider = createMemoryInvoicingProvider();
  const options = createTestInvoiceOptions(memory, { provider });
  await retryDraftInvoices(memory.database, options);
  expect(provider.documents.has(draft.id)).toBe(false);
  await expect(issueDraftInvoice(memory.database, draft.id, options)).rejects.toMatchObject({
    reason: "provider-other",
  });
});
