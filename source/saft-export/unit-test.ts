import { expect, test } from "vitest";
import { createMemoryInvoicingProvider } from "@sharadox/invoice-web-library/memory-provider";
import { createRecordedInvoicingProvider } from "@sharadox/invoice-web-library/recorded-provider";
import { exportSaft } from "@sharadox/invoice-web-library/saft-export";
import type { InvoiceOptions } from "@sharadox/invoice-web-library/invoice-options/type";
import type { InvoicingProvider } from "@sharadox/invoice-web-library/invoicing-provider/type";

const options = (provider: InvoicingProvider = createMemoryInvoicingProvider()): InvoiceOptions => ({
  configuration: { currency: "EUR", pricesIncludeTax: true, timeZone: "Europe/Lisbon" },
  provider,
  readCustomer: async () => ({ code: "c", name: "Ana" }),
  now: () => new Date("2027-03-29T10:00:00Z"),
});

test("a month's file from the provider, for months from 2015 to this one", async () => {
  expect(await exportSaft({ year: 2027, month: 3 }, options())).toEqual({
    status: "ready",
    url: "https://memory.invalid/saft/2027-3.xml",
  });
  for (const period of [
    { year: 2027, month: 4 },
    { year: 2014, month: 12 },
    { year: 2027, month: 0 },
    { year: 2026, month: 13 },
    { year: 2026.5, month: 1 },
    { year: 2026, month: 1.5 },
  ])
    await expect(exportSaft(period, options())).rejects.toMatchObject({ reason: "period-invalid" });
});

test("providers without the export, or failing, are refused", async () => {
  await expect(exportSaft({ year: 2027, month: 1 }, options(createRecordedInvoicingProvider()))).rejects.toMatchObject({
    reason: "provider-unsupported",
  });
  const failing = createMemoryInvoicingProvider();
  failing.failNext("provider-conflict");
  await expect(exportSaft({ year: 2027, month: 1 }, options(failing))).rejects.toMatchObject({
    reason: "provider-conflict",
  });
});
