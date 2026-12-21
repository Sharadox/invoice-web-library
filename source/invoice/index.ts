/** The document types, in the order screens list them. */
export const INVOICE_KINDS = ["invoice", "invoice-receipt", "receipt", "credit-note"] as const;

/** The states of a document (see `InvoiceState`). */
export const INVOICE_STATES = ["draft", "issued", "sent", "canceled"] as const;

/** Where a document comes from (see `InvoiceOrigin`). */
export const INVOICE_ORIGINS = ["draft", "invoice-express", "moloni", "memory", "recorded"] as const;

/** The longest line description, the providers' limit (InvoiceXpress takes 200 characters). */
export const INVOICE_DESCRIPTION_MAXIMUM_LENGTH = 200;

/** The most lines a document takes. */
export const INVOICE_LINE_MAXIMUM = 500;

/** The longest number or ATCUD typed in for a document made elsewhere. */
export const INVOICE_NUMBER_MAXIMUM_LENGTH = 60;

/** The longest reason for a cancellation or a credit note. */
export const INVOICE_REASON_MAXIMUM_LENGTH = 2000;
