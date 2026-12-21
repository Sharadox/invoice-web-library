import { expect, test } from "vitest";
import { createRecordedInvoicingProvider } from "@sharadox/invoice-web-library/recorded-provider";

test("issues nothing and can do nothing", async () => {
  const provider = createRecordedInvoicingProvider();
  expect(provider.identifier).toBe("recorded");
  expect(provider.capabilities).toEqual([]);
  const reference = { kind: "invoice" as const, externalId: "1" };
  for (const call of [
    () => provider.issueInvoice({} as never),
    () => provider.issueInvoiceReceipt({} as never),
    () => provider.issueCreditNote({} as never),
    () => provider.issueReceipt({} as never),
    () => provider.readPdf(reference),
    () => provider.cancel(reference, "x"),
    () => provider.send(reference, { to: "a@example.com" }),
    () => provider.exportSaft({ year: 2027, month: 1 }),
  ])
    await expect(call()).rejects.toMatchObject({ identifier: "provider-unsupported" });
});
