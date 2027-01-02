# Changelog

What changed in each version of `@sharadox/invoice-web-library`, newest first.

## 0.2.17

Documentation from its JSDoc: documentation.json, llms.txt and a short README, written by documentation-generate; a shorter agent guide.

## 0.2.16

interface-web-library 0.5.13: on a phone a card's buttons share the row even when drawn wide.

## 0.2.15

interface-web-library 0.5.12: a card's actions on one row, open lists never painted over.

## 0.2.14

One copy of each library: interface 0.5.11-development.80, money 0.1.10-development.36, file 0.1.13-development.44.

## 0.2.13

Interface 0.5.10, file 0.1.12, money 0.1.9 (one copy across the sites); a unit test checks every titled card says what it is.

## 0.2.12

A document without a number yet says No Number Yet (Ainda sem Número) in its Number column, never its state a second time; interface-web-library 0.5.9, file-web-library 0.1.11, money-web-library 0.1.8.

## 0.2.11

Built with interface-web-library 0.5.8-development.69 and the newest file and money builds.

## 0.2.10

The record form's Choose PDF wraps inside its button when too narrow, so the form fits a dialog on a 320 px phone (its card no longer holds more than its width).

## 0.2.9

The record form fits its box: its fields and buttons wrap (one column, each button on its own line in a phone's dialog) instead of reaching past a dialog's width, and the uploaded PDF's name shows under the drop zone. Uses interface-web-library 0.5.7-development.66, file-web-library 0.1.9-development.32, money-web-library 0.1.6-development.24.

## 0.2.8

Uses the newest development builds (web-library 0.12.1-development.75, interface-web-library 0.5.5-development.59 and the libraries below them), so the Luis Pires Decor sites install one copy of each.

## 0.2.7

InvoiceRecordForm: Save Draft keeps the figures shown after "Draft saved."; a `kind` property (a draft's own kind) hides Type and names the button ("Record Credit Note", "Registar Nota de Crédito").

## 0.2.6

A document made elsewhere can be saved as a draft before its PDF is there: saveInvoiceDraft and the invoice-draft-save operation (its typed number and ATCUD in a new presence table, invoice_recorded_draft, shown as the document's recordedDraft), never issued by a provider set up later; recordInvoice with draftInvoiceId and the PDF records it. InvoiceRecordForm has Save Draft (onDraftSave) and takes a saved draft's figures (draft); Record still waits for the PDF.

## 0.2.5

Uses interface-web-library 0.5.4-development.56 (and money-web-library 0.1.4-development.17, file-web-library 0.1.7-development.25 where it uses them), so the platform installs one copy of each.

## 0.2.4

Recording a payment never depends on its document any more: with a provider that can't issue (recorded), planInvoice plans a draft (To Invoice) instead of refusing, retryDraftInvoices tries nothing, an issuing provider set up later takes such drafts over (but receipts), and recordInvoice (and invoice-record) turns a queued draft into the document made elsewhere with draftInvoiceId. New refusal invoice-not-draft.

## 0.2.3

interface-web-library 0.5.3: one copy.

## 0.2.2

Moves to interface-web-library 0.5.2-development.50, file-web-library 0.1.3-development.13 and money-web-library 0.1.2-development.11: the one interface build every site shares.

## 0.2.1

Pins the platform's shared development builds: interface-web-library 0.5.0-development.43, money-web-library 0.1.1-development.7 and file-web-library 0.1.2-development.10, so every platform library gets one copy of each.

## 0.2.0

The invoices: one InvoicingProvider interface with InvoiceXpress v3, Moloni v1 (OAuth2), recorded (documents made elsewhere, such as Sage 50c) and memory providers; drafts issued once and retried; credit notes, receipts, cancel, email, PDFs as files, the SAF-T month; the tables, the operations for agents, the invoices table and the record form.

## 0.1.0

Started from the Sharadox library template: the scaffold, its license and the branch flow.
