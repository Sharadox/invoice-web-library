import { currencyDigits } from "@sharadox/money-web-library/currency-digits";
import { writeDecimal } from "@sharadox/money-web-library/decimal-write";
import { createMoney } from "@sharadox/money-web-library/money";
import { multiplyMoney } from "@sharadox/money-web-library/money-multiply";
import type { Money } from "@sharadox/money-web-library/money/type";

/**
 * An amount a provider wrote in major units (`221.4`, `"221.40"`), as Money in minor units, rounded half up.
 *
 * @example
 * readProviderAmount(221.4, "EUR"); // { amount: 22140, currency: "EUR" }
 */
export function readProviderAmount(value: number | string, currency: string): Money {
  return multiplyMoney(createMoney(10 ** currencyDigits(currency), currency), value);
}

/**
 * Money as the number in major units providers' JSON takes (`12.3` for €12.30).
 *
 * @example
 * writeProviderAmount(createMoney(1230, "EUR")); // 12.3
 */
export function writeProviderAmount(money: Money): number {
  return Number(writeDecimal(money));
}

/**
 * A country's English name from its ISO 3166-1 code, as providers' client records take it (`PT` → `Portugal`).
 *
 * @example
 * countryName("PT"); // "Portugal"
 */
export function countryName(countryCode: string): string {
  return new Intl.DisplayNames(["en"], { type: "region" }).of(countryCode.toUpperCase())!;
}
