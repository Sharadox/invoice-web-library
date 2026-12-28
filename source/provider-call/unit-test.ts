import { expect, test } from "vitest";
import { InvoicingProviderError } from "@sharadox/invoice-web-library/invoicing-provider-error";
import { callProvider } from "@sharadox/invoice-web-library/provider-call";

test("a provider's failure becomes a refusal; anything else passes through", async () => {
  expect(await callProvider(async () => 1)).toBe(1);
  await expect(
    callProvider(async () => {
      throw new InvoicingProviderError("provider-conflict");
    }),
  ).rejects.toMatchObject({ name: "InvoiceRefusal", reason: "provider-conflict" });
  await expect(
    callProvider(async () => {
      throw new TypeError("crash");
    }),
  ).rejects.toThrow("crash");
});
