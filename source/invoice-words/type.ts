/** The languages of the invoice screens: English and European Portuguese. */
export type InvoiceLocale = "en" | "pt";

/** A text in every language of the screens. */
export type InvoiceText = Record<InvoiceLocale, string>;
