import { expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { checkInvoiceFigures } from "@sharadox/invoice-web-library/invoice-figure-check";

const euros = (amount: number) => createMoney(amount, "EUR");
const figures = {
  number: "  FR  2027/14 ",
  atcud: " JJ37GTBF-14",
  issuedOn: "2027-03-29",
  total: euros(123),
  tax: euros(23),
};

test("answers the number and ATCUD trimmed, and refuses figures that aren't ones", () => {
  expect(checkInvoiceFigures(figures, "EUR")).toEqual({ number: "FR 2027/14", atcud: "JJ37GTBF-14" });
  expect(() => checkInvoiceFigures({ ...figures, number: "" }, "EUR")).toThrow("number-invalid");
  expect(() => checkInvoiceFigures({ ...figures, atcud: "x".repeat(61) }, "EUR")).toThrow("atcud-invalid");
  expect(() => checkInvoiceFigures({ ...figures, issuedOn: "2027-13-45" }, "EUR")).toThrow("date-invalid");
  expect(() => checkInvoiceFigures({ ...figures, tax: euros(124) }, "EUR")).toThrow("amount-invalid");
  expect(() => checkInvoiceFigures(figures, "USD")).toThrow("amount-invalid");
});
