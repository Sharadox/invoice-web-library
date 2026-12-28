import { expect, test } from "vitest";
import { invoiceToday } from "@sharadox/invoice-web-library/invoice-today";

const configuration = { currency: "EUR", pricesIncludeTax: true, timeZone: "Europe/Lisbon" };

test("today is the company's date, not the server's", () => {
  expect(invoiceToday({ configuration, now: () => new Date("2027-03-28T23:30:00Z") })).toBe("2027-03-29");
  expect(
    invoiceToday({
      configuration: { ...configuration, timeZone: "America/New_York" },
      now: () => new Date("2027-03-29T01:00:00Z"),
    }),
  ).toBe("2027-03-28");
  expect(invoiceToday({ configuration })).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});
