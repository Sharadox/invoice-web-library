import { expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { checkInvoiceLines } from "@sharadox/invoice-web-library/invoice-line-check";

const line = { description: " Cushion ", quantity: 2, unitAmount: createMoney(1000, "EUR"), taxRateBasisPoints: 2300 };

test("lines are trimmed and their quantities written with three places", () => {
  expect(checkInvoiceLines([line, { ...line, quantity: "0.5" }, { ...line, quantity: "12.125" }], "EUR")).toEqual([
    { description: "Cushion", quantity: "2.000", unitAmount: createMoney(1000, "EUR"), taxRateBasisPoints: 2300 },
    { description: "Cushion", quantity: "0.500", unitAmount: createMoney(1000, "EUR"), taxRateBasisPoints: 2300 },
    { description: "Cushion", quantity: "12.125", unitAmount: createMoney(1000, "EUR"), taxRateBasisPoints: 2300 },
  ]);
});

test("refuses lines that aren't ones", () => {
  for (const wrong of [
    [],
    Array.from({ length: 501 }, () => line),
    [{ ...line, description: "  " }],
    [{ ...line, description: "x".repeat(201) }],
    [{ ...line, quantity: 0 }],
    [{ ...line, quantity: "1.0005" }],
    [{ ...line, quantity: "two" }],
    [{ ...line, quantity: "1000000000" }],
    [{ ...line, unitAmount: createMoney(1000, "USD") }],
    [{ ...line, unitAmount: createMoney(-1, "EUR") }],
    [{ ...line, unitAmount: { amount: 0.5, currency: "EUR" } }],
    [{ ...line, taxRateBasisPoints: 23.5 }],
    [{ ...line, taxRateBasisPoints: -1 }],
    [{ ...line, taxRateBasisPoints: 10001 }],
  ])
    expect(() => checkInvoiceLines(wrong, "EUR"), JSON.stringify(wrong).slice(0, 80)).toThrow("lines-invalid");
});
