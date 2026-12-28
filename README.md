# @sharadox/invoice-web-library

Invoices for web applications: invoices, invoice-receipts, receipts and credit notes issued through a certified
invoicing provider, or recorded from elsewhere, behind one provider interface.

- **Portugal's rules:** only certified software may issue invoices there, so this library never makes a legal
  document itself. A provider does (InvoiceXpress, Moloni), or the company makes it in its own program (Sage 50c) and
  records it here with its number, ATCUD and PDF.
- **One interface, `InvoicingProvider`:** issuing an invoice, an invoice-receipt, a credit note and a receipt; the
  PDF; email; cancel; the monthly SAF-T (PT) file. Each provider says which of these it can do (`capabilities`), and
  the library refuses what it can't (`provider-unsupported`).
- **Providers included:** InvoiceXpress (API v3), Moloni (API v1, OAuth2), `recorded` (documents made elsewhere) and
  `memory` (tests, previews). Each is tested against its documented requests and answers, never the network.
- **Never twice:** a document is planned (a draft row, in the application's transaction), then issued with its id as
  the provider's idempotency key. A provider that fails leaves the draft with its failure, and the hourly
  `retryDraftInvoices` issues it later; a retry finds the document made before instead of making another.
- **The Database rules:** Postgres tables built with `@sharadox/database-web-library`'s helpers: UUIDv7 ids, the audit
  columns, one table per type (`invoice_invoice`, `invoice_credit_note`…, exactly one), one table per origin
  (`invoice_draft`, `invoice_invoice_express`, `invoice_moloni`, `invoice_recorded`…, exactly one), presence tables
  (`invoice_canceled`, `invoice_sent`, `invoice_file`).
- **Money** is `@sharadox/money-web-library`'s (integer minor units); **files** are `@sharadox/file-web-library`'s (the
  PDFs, checked as uploads before they are stored).
- **Agent-first:** every action is a declared operation (`createInvoiceOperations`) with zod schemas.
- **Screens:** the invoices table and the "record an invoice" form, in English and Portuguese, made of
  `@sharadox/interface-web-library`'s pieces.

## Install

```sh
pnpm add @sharadox/invoice-web-library
pnpm add -D @electric-sql/pglite   # for createTestInvoiceDatabase in tests
```

The screens need React 19; everything else runs on the server with Kysely. The tables need file-web-library's
(`FILE_MIGRATIONS`) in the same schema, as `invoice_file` references `file`.

## Configuration

`migrateInvoice(database, { schema, actorTable })` makes the tables (`platform` and `account.application_account` by
default; give the same options every time, the migrations are checksummed). Every other function takes
`InvoiceOptions`:

| Option          | Meaning                                                                                                                            |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `configuration` | `{ currency, pricesIncludeTax, timeZone }`: the company's currency (`EUR`), whether line prices include VAT, its time zone (dates) |
| `provider`      | The `InvoicingProvider` the company issues through (below)                                                                         |
| `readCustomer`  | `(partyId) => InvoiceCustomer`: the client's name, tax number, email and address, from the party library                           |
| `files`         | file-web-library's `{ fileStorage, branch, area }`, where PDFs go (`<branch>/<area>/invoice/<id>.pdf`)                             |
| `deliver`       | Optional: emails a document the provider can't (the application's own email with the PDF attached)                                 |
| `onEvent`       | Optional: told `invoice-issued`, `invoice-failed`, `invoice-recorded`, `invoice-canceled`, `invoice-sent`                          |
| `now`           | Optional clock, for tests                                                                                                          |

### InvoiceXpress

```ts
const provider = createInvoiceExpressProvider({ apiKey: process.env.INVOICE_EXPRESS_API_KEY! });
```

`apiKey` (the account's API key, sent as the `api_key` query parameter, as v3 requires; v3 needs no account name);
optional `sequenceId` (a series), `itemName` (`Service`) and `unit` (`service`) for the items, `taxName(basisPoints)`
(the account's tax names, `IVA23` by default), `taxExemptionCode` (for lines at 0%, `M07`…), `paymentMechanisms`
(our payment methods to InvoiceXpress's codes; `INVOICE_EXPRESS_PAYMENT_MECHANISMS` by default: card `CC`,
multibanco `MB`, bank-transfer `TB`, cash `NU`, mb-way and credit `OU`).

### Moloni

```ts
// Once, when the company connects Moloni (its OAuth2 sign-in):
redirect(createMoloniAuthorizationAddress({ clientId, redirectUri }));
const tokens = await requestMoloniTokens({ clientId, clientSecret }, { code, redirectUri });
await tokenStore.write(tokens); // the application stores them, encrypted

const provider = createMoloniProvider({
  clientId,
  clientSecret,
  tokens: tokenStore,
  companyId: 5,
  documentSetId: 1,
  productId: 9,
  taxIds: { 2300: 1, 1300: 2, 600: 3 },
  exemptionReason: "M07",
  paymentMethodIds: { card: 1, "bank-transfer": 2, multibanco: 3, "mb-way": 4, cash: 5 },
  customer: { languageId: 1, maturityDateId: 1, paymentMethodId: 1 },
});
```

The access token lasts an hour and is refreshed (and written to `tokens`) a minute before it ends; the refresh token
lasts 14 days, so a company that goes 14 days without an invoice signs in to Moloni again. Moloni's ids
(`companyId`, `documentSetId`, the one generic `productId`, `taxIds` by rate in basis points, payment methods,
language, maturity date) are the company's, read once from its Moloni account. Its sandbox is Moloni's demo company,
which Moloni opens for a developer on request.

### Recorded and memory

`createRecordedInvoicingProvider()` can do nothing (its capabilities are empty): with it, documents are made
elsewhere and entered with `recordInvoice` (and the form). What the application plans (a paid payment's
invoice-receipt, say) is still planned, as a draft naming `recorded`, so recording the payment never depends on its
document: the drafts are the To Invoice list (`listInvoices` with `states: ["draft"]`), each turned into the document
made elsewhere with `recordInvoice({ draftInvoiceId, … })`. Issuing it at once (`issueInvoice`, `invoice-issue`) is
refused as `provider-records-only`; `issueDraftInvoice` records a `provider-unsupported` failure (`invoice-failed`);
the hourly retry tries nothing. A company that sets up an issuing provider later has its queued drafts (but receipts)
issued by it. `createMemoryInvoicingProvider({ capabilities?, pdfPending? })`
keeps its documents in memory (numbers `FT M/1`, ATCUD `MEMORY-1`), for tests and previews; `failNext(identifier)`
makes the next call fail.

## Which provider

| Step                     | InvoiceXpress v3                           | Moloni v1                                                    | Recorded              |
| ------------------------ | ------------------------------------------ | ------------------------------------------------------------ | --------------------- |
| Invoice, invoice-receipt | Yes                                        | Yes                                                          | Typed in              |
| Credit note              | Yes, against its own or any number         | Only against its own, and only if it gives line ids (below)  | Typed in (by the API) |
| Receipt of an invoice    | Yes (partial payments)                     | Yes                                                          | Typed in (by the API) |
| Never twice on a retry   | Yes (`proprietary_uid`, `Idempotency-Key`) | Documents yes (`our_reference`); receipts not (no reference) | Not needed            |
| ATCUD                    | Yes                                        | Not in its documented answers (`N/D`)                        | Typed in              |
| PDF                      | Yes                                        | Yes (`getPDFLink`)                                           | Uploaded              |
| Email to the client      | Yes                                        | No: the application's `deliver`                              | `deliver`             |
| Cancel (same day)        | Yes                                        | Yes                                                          | Recorded as canceled  |
| SAF-T (PT) month         | Yes                                        | No: exported in Moloni's own screens                         | From Sage             |
| Credentials              | One API key                                | OAuth2: client id and secret, tokens refreshed and stored    | None                  |

**InvoiceXpress covers more of the flow.** Moloni can't email or export SAF-T through its API, documents no ATCUD in
its answers, and needs each credited line's `document_product_id` (not in its documented `getOne` answer: credit
notes are refused as `provider-unsupported` until its sandbox shows it), so its credit notes, ATCUD and the request
format (`application/x-www-form-urlencoded` with `json=true`, as documented) wait on a test in its sandbox.

## Example

```ts
import { issueInvoice } from "@sharadox/invoice-web-library/invoice-issue";
import { retryDraftInvoices } from "@sharadox/invoice-web-library/invoice-retry";

const invoice = await issueInvoice(
  database,
  {
    kind: "invoice-receipt",
    customerPartyId,
    lines: [
      {
        description: "Reupholstering an armchair",
        quantity: 1,
        unitAmount: createMoney(12300, "EUR"),
        taxRateBasisPoints: 2300,
      },
    ],
  },
  options,
);
if (invoice.state === "draft") notifyStaff(invoice.failures.at(-1)); // retried hourly

// Inside a payment's transaction: plan it there, issue it after the commit.
const id = await inTransaction(database, async (transaction) => {
  await recordPayment(transaction, payment);
  return planInvoice(transaction, { kind: "invoice-receipt", customerPartyId, lines }, options);
});
await issueDraftInvoice(database, id, options);

// The hourly job:
await retryDraftInvoices(database, options);
```

## Tables

All in the schema given (`platform`), each with `id` (UUIDv7) and the audit columns.

- `invoice`: `customer_party_id` (the party library's `party`, a plain id), `total_amount` and `tax_amount` (minor
  units: the provider's figures once issued), `issued_on`.
- Its type, exactly one: `invoice_invoice`, `invoice_invoice_receipt`, `invoice_receipt`, `invoice_credit_note`.
- Its origin, exactly one: `invoice_draft` (`provider_identifier`: still to issue), `invoice_invoice_express`
  (`external_id`, `number`, `atcud`, `permalink_token`), `invoice_moloni` and `invoice_memory` (`external_id`,
  `number`, `atcud`), `invoice_recorded` (`number` unique, `atcud`).
- `invoice_recorded_draft` (`number`, `atcud`): a presence table, the figures typed for a draft of a document made
  elsewhere saved before its PDF (`saveInvoiceDraft`); recording it deletes the row.
- `invoice_line`: `position`, `description`, `quantity` (3 decimals), `unit_amount`, `tax_rate_basis_points`.
- `invoice_credit_note_of` (`credited_invoice_id`, `reason_text`) and `invoice_receipt_of` (`paid_invoice_id`,
  `payment_method_identifier`): what a credit note credits and a receipt pays (`RESTRICT`: the invoice stays).
- `invoice_file` (`file_id`, `RESTRICT`: the PDF's file is deleted first), `invoice_issue_failed`
  (`message_identifier`, one per failed attempt), `invoice_canceled` (`reason_text`), `invoice_sent`.

`INVOICE_OUTSIDE_REFERENCES` lists the references to other libraries' tables. Who acts is the transaction setting
`<schema>.actor`, read by the audit trigger.

## API

Every module is imported by its folder: `@sharadox/invoice-web-library/<folder>`; types from `<folder>/type`.

### Documents

- **`invoice-issue`** `issueInvoice(database, plan, options)` (plan, then issue; refused `provider-records-only`
  when the provider can't issue) and `issueDraftInvoice(database, invoiceId, options)` (issue a planned draft; a
  failure is recorded and the draft answered; a provider that issues takes over a draft planned under one that
  couldn't, but a receipt).
- **`invoice-plan`** `planInvoice(database, plan, options)` → id: checks and stores a draft (`InvoicePlan`: an
  invoice or invoice-receipt with `customerPartyId` and `lines`, a credit note with `creditedInvoiceId`, `lines` and
  `reason`, a receipt with `paidInvoiceId`, `amount` and `paymentMethod`; `issuedOn` today by default). With a
  provider that can't issue (`recorded`) the draft names it and waits for the document made elsewhere.
- **`invoice-retry`** `retryDraftInvoices(database, options, { limit? })` → `{ issued, failed }` (nothing tried when
  the provider can't issue).
- **`invoice-record`** `recordInvoice(database, recording, options)`: a document made elsewhere (`InvoiceRecording`:
  `InvoiceNewRecording` with its kind, client or source, and lines; or `InvoiceDraftRecording`, `{ draftInvoiceId,
number, atcud, issuedOn, total, tax, fileId }`, which turns a queued draft into it, keeping its kind, client and
  lines; a draft saved before its PDF is recorded the same way).
- **`invoice-draft-save`** `saveInvoiceDraft(database, draft, options)`: a draft of a document made elsewhere, saved
  before its PDF (`InvoiceDraftSave`: `{ kind: "invoice" | "invoice-receipt", customerPartyId, number, atcud,
issuedOn, total, tax }`, or `{ draftInvoiceId, …figures }` for new figures of a draft there is). It stays a draft of
  the `recorded` provider (To Invoice; never issued by a provider set up later), its typed number and ATCUD in the
  document's `recordedDraft`, until `recordInvoice({ draftInvoiceId, …figures, fileId })`. The figures are checked
  by **`invoice-figure-check`** `checkInvoiceFigures(figures, currency)`, as `recordInvoice` checks them.
- **`invoice-cancel`** `cancelInvoice(database, { invoiceId, reason }, options)`.
- **`invoice-send`** `sendInvoice(database, { invoiceId, to, subject?, body? }, options)`.
- **`invoice-pdf-read`** `readInvoicePdf(database, invoiceId, options)` → `{ fileId }`; **`invoice-pdf-store`**
  `storeInvoicePdf(server, invoiceId, bytes)`.
- **`saft-export`** `exportSaft({ year, month }, options)` → `pending`, `ready` with `url`, or `empty`.
- **`invoice-read`** `readInvoice(database, id, currency)` → `Invoice | null`; **`invoice-list`**
  `listInvoices(database, { customerPartyId?, kinds?, states?, from?, to?, search?, cursor?, limit? }, currency)` →
  `Page<InvoiceSummary>`; **`invoice-select`** the query both use.
- **`invoice`** `INVOICE_KINDS`, `INVOICE_STATES` (`draft`, `issued`, `sent`, `canceled`), `INVOICE_ORIGINS`, the
  limits, and the types `Invoice`, `InvoiceSummary`, `InvoiceLine`, `InvoiceCustomer`, `InvoiceConfiguration`.
- **`invoice-refusal`** `InvoiceRefusal` (`reason`: see its type) and `isInvoiceRefusal`.
- Helpers: `invoice-line-check`, `invoice-today`, `provider-amount`, `provider-call`, `conflict-refuse`.

### Providers

- **`invoicing-provider`** (type only) `InvoicingProvider`, `InvoicingCapability`, `ProviderDocument`,
  `ProviderCreditNote`, `ProviderReceipt`, `IssuedDocument`, `ProviderReference`, `ProviderEmail`, `SaftPeriod`,
  `SaftExport`; **`invoicing-provider-error`** `InvoicingProviderError` (`provider-unavailable`,
  `provider-authentication`, `provider-refused`, `provider-missing`, `provider-conflict`, `provider-unsupported`).
- **`invoice-express-provider`** `createInvoiceExpressProvider(options)`, `INVOICE_EXPRESS_ADDRESS`,
  `INVOICE_EXPRESS_PAYMENT_MECHANISMS`.
- **`moloni-provider`** `createMoloniProvider(options)`; **`moloni-grant`** `MOLONI_ADDRESS`,
  `createMoloniAuthorizationAddress`, `requestMoloniTokens` (types `MoloniTokens`, `MoloniTokenStore`).
- **`recorded-provider`** `createRecordedInvoicingProvider()`; **`memory-provider`** `createMemoryInvoicingProvider`.

### Database and tests

- **`invoice-migrate`** `migrateInvoice(database, options?)`; **`invoice-migration`** `createInvoiceMigrations`,
  `INVOICE_MIGRATION_TABLE`, `INVOICE_TABLES`, `INVOICE_ISSUED_TABLES`, `INVOICE_OUTSIDE_REFERENCES`;
  **`invoice-database`** (type) `InvoiceDatabase`.
- **`test-invoice-database`** `createTestInvoiceDatabase()`: Postgres in memory with the tables, file-web-library's,
  a memory file storage and `createActor`. **`test-invoice-options`** `createTestInvoiceOptions(memory, overrides?)`.
- **`test-invoice-express`** `createTestInvoiceExpress()` and **`test-moloni`** `createTestMoloni()`: stand-ins for
  the two APIs (a `fetch` answering the documented requests), with `requests`, `documents` and `failNext`.

### Operations (agent-first)

**`invoice-operation`** `createInvoiceOperations(options)` → `{ "invoice-list", "invoice-read", "invoice-issue",
"invoice-credit", "invoice-record", "invoice-draft-save", "invoice-cancel", "invoice-pdf-read", "invoice-send", "invoice-saft-export" }`,
each `{ name, way, description, input, output, run(database, input) }`. The application serves each at
`/api/<object>/<verb>`, checks the Action it chooses in the operation's `way`, parses the input, and answers an
`InvoiceRefusal` as `{ "refused": reason }`.

### Screens

- **`invoice-table`** `InvoiceTable({ locale, invoices, readInvoicePage, invoiceHref, customerName?, caption?, addAction? })`.
- **`invoice-record-form`** `InvoiceRecordForm({ locale, customerPartyId, currency, today, onRecord, onDraftSave?, draft?, createUpload, completeUpload, send?, kind?, title? })`:
  Record waits for the PDF, whose name shows once stored ("Chosen PDF: FR 14.pdf"); the fields and buttons wrap to
  the form's width (one column in a phone's dialog); Save Draft (with `onDraftSave`) saves the figures without it and keeps them shown;
  `draft` fills the form with a saved draft's figures; `kind` (a draft's own kind) hides Type and names the button
  ("Record Credit Note", "Registar Nota de Crédito").
- **`invoice-words`** `INVOICE_WORDS`, `say(text, locale)`, `explainInvoiceRefusal(refusal, locale)`.

## Adding a provider

1. **A module** `source/<name>-provider/` with `create<Name>Provider(options)` returning an `InvoicingProvider`:
   its `identifier` (kebab case, the origin's name), its `capabilities`, and every method (an unsupported one throws
   `InvoicingProviderError("provider-unsupported")`). Issue each document with the `invoiceId` as the provider's
   idempotency key or reference, so a retry finds it; answer `IssuedDocument` with the provider's own number (with
   its AT code, `FT 2027/14`), ATCUD and totals; map failures to `InvoicingProviderError` identifiers (unreachable
   `provider-unavailable`, keys `provider-authentication`, refusals `provider-refused`…). Amounts cross with
   `readProviderAmount` and `writeProviderAmount`.
2. **A stand-in** `source/test-<name>/`, a `fetch` answering the provider's documented requests, and tests of the
   provider against it (never the network), to 100% coverage.
3. **A migration** (a new numbered one, never an edit): its origin table `invoice_<name>` (`invoice_id` unique,
   `external_id` unique, `number`, `atcud`, and what else it gives), and the `invoice_origin` exactly-one check made
   again with the new table in its list (database-web-library's `createTypeCheck`).
4. **The names:** the identifier in `INVOICE_ORIGINS`, its table in `INVOICE_ISSUED_TABLES` and `INVOICE_TABLES`,
   and its columns in `invoice-select`'s joins (the number, ATCUD and external id coalesce over every origin).
5. **The README's table** of what it can do, and a changelog entry.

## License

Licença de Código Aberto Sharadox (Sharadox Open Source License), versão 0.3.0. See [LICENSE.md](LICENSE.md): the
[Portuguese text](source/license/portuguese.md) is the binding one, the [English translation](source/license/english.md)
is for convenience.
