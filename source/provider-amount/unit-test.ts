import { expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { countryName, readProviderAmount, writeProviderAmount } from "@sharadox/invoice-web-library/provider-amount";

test("reads major units exactly into minor units", () => {
  expect(readProviderAmount(221.4, "EUR")).toEqual(createMoney(22140, "EUR"));
  expect(readProviderAmount("0.1", "EUR")).toEqual(createMoney(10, "EUR"));
  expect(readProviderAmount(1500, "JPY")).toEqual(createMoney(1500, "JPY"));
});

test("writes minor units as a number of major units", () => {
  expect(writeProviderAmount(createMoney(1230, "EUR"))).toBe(12.3);
  expect(writeProviderAmount(createMoney(5, "EUR"))).toBe(0.05);
});

test("names countries in English", () => {
  expect(countryName("pt")).toBe("Portugal");
  expect(countryName("ES")).toBe("Spain");
});
