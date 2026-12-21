import { expect, test } from "vitest";
import { InvoiceRefusal, isInvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";

test("a refusal carries its reason and is told apart from other errors", () => {
  const refusal = new InvoiceRefusal("invoice-draft");
  expect(refusal.reason).toBe("invoice-draft");
  expect(refusal.message).toBe("invoice-draft");
  expect(refusal.name).toBe("InvoiceRefusal");
  expect(isInvoiceRefusal(refusal)).toBe(true);
  expect(isInvoiceRefusal(new Error("invoice-draft"))).toBe(false);
});
