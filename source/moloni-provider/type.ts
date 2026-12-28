import type { MoloniDeveloper, MoloniTokenStore } from "@sharadox/invoice-web-library/moloni-grant/type";

/**
 * How a Moloni company issues documents. Every `*_id` is one of the company's own records, read once from Moloni's
 * endpoints (`documentSets/getAll`, `products/getAll`, `taxes/getAll`, `paymentMethods/getAll`,
 * `maturityDates/getAll`, `languages/getAll`, `countries/getAll`).
 */
export interface MoloniOptions extends MoloniDeveloper {
  companyId: number;
  tokens: MoloniTokenStore;
  /** The series (document set) of every document. */
  documentSetId: number;
  /** The product every line is issued under (a service; Moloni needs one per line), with the line's text as its name. */
  productId: number;
  /** The company's VAT taxes by rate in basis points (`{ 2300: 1999, 1300: 2000, 600: 2001 }`). */
  taxIds: Record<number, number>;
  /** The exemption reason (`M07`…) of lines at 0%, which Moloni requires on them. */
  exemptionReason?: string;
  /** Payment methods (payment-web-library's, `card`, `mb-way`…) as the company's `payment_method_id`s; receipts need theirs. */
  paymentMethodIds: Record<string, number>;
  /** What a new client is made with. */
  customer: {
    languageId: number;
    maturityDateId: number;
    paymentMethodId: number;
    /** Countries by ISO code as Moloni's `country_id` (Portugal is 1); `{ PT: 1 }` by default. */
    countryIds?: Record<string, number>;
  };
}
