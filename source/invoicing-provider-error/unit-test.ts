import { expect, test } from "vitest";
import {
  InvoicingProviderError,
  isInvoicingProviderError,
} from "@sharadox/invoice-web-library/invoicing-provider-error";

test("an error names why, with the provider's messages", () => {
  const error = new InvoicingProviderError("provider-refused", ["No items element provided"]);
  expect(error.identifier).toBe("provider-refused");
  expect(error.details).toEqual(["No items element provided"]);
  expect(error.message).toBe("provider-refused: No items element provided");
  expect(error.name).toBe("InvoicingProviderError");
  expect(isInvoicingProviderError(error)).toBe(true);
  expect(isInvoicingProviderError(new Error("provider-refused"))).toBe(false);
});

test("without messages, the identifier alone", () => {
  expect(new InvoicingProviderError("provider-unavailable").message).toBe("provider-unavailable");
});
