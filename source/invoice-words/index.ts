import type { FileDropWords } from "@sharadox/file-web-library/file-drop/type";
import type { InvoiceRefusalReason } from "@sharadox/invoice-web-library/invoice-refusal/type";
import type { InvoiceKind, InvoiceState } from "@sharadox/invoice-web-library/invoice/type";
import type { InvoiceLocale, InvoiceText } from "@sharadox/invoice-web-library/invoice-words/type";

/** Each refusal's sentence. */
const REFUSAL: Record<InvoiceRefusalReason, InvoiceText> = {
  "invoice-missing": { en: "That document doesn't exist.", pt: "Esse documento não existe." },
  "file-missing": { en: "Upload the document's PDF first.", pt: "Carregue primeiro o PDF do documento." },
  "files-missing": { en: "Files can't be stored here.", pt: "Não é possível guardar ficheiros aqui." },
  "lines-invalid": {
    en: "Check the lines: each needs a description, a quantity and a price.",
    pt: "Verifique as linhas: cada uma precisa de descrição, quantidade e preço.",
  },
  "amount-invalid": { en: "Check the amounts.", pt: "Verifique os valores." },
  "date-invalid": { en: "Choose a valid date.", pt: "Escolha uma data válida." },
  "number-invalid": {
    en: "Type the document's number as printed.",
    pt: "Escreva o número do documento como está impresso.",
  },
  "atcud-invalid": {
    en: "Type the document's ATCUD as printed.",
    pt: "Escreva o ATCUD do documento como está impresso.",
  },
  "reason-invalid": { en: "Say why, in up to 2000 characters.", pt: "Indique o motivo, até 2000 caracteres." },
  "email-invalid": { en: "Type a valid email address.", pt: "Escreva um endereço de email válido." },
  "period-invalid": {
    en: "Choose a month that has passed or is under way.",
    pt: "Escolha um mês já passado ou em curso.",
  },
  "payment-method-invalid": { en: "Choose how it was paid.", pt: "Escolha como foi pago." },
  "number-taken": { en: "Another document has that number.", pt: "Outro documento tem esse número." },
  "file-in-use": { en: "That PDF belongs to another document.", pt: "Esse PDF pertence a outro documento." },
  "file-not-pdf": { en: "The file must be a PDF.", pt: "O ficheiro tem de ser um PDF." },
  "invoice-draft": { en: "That document hasn't been issued yet.", pt: "Esse documento ainda não foi emitido." },
  "invoice-not-draft": {
    en: "That document is already issued.",
    pt: "Esse documento já foi emitido.",
  },
  "invoice-canceled": { en: "That document is canceled.", pt: "Esse documento está anulado." },
  "invoice-not-creditable": {
    en: "Only invoices and invoice-receipts can be credited.",
    pt: "Só faturas e faturas-recibo podem ser creditadas.",
  },
  "invoice-not-payable": { en: "Only invoices take receipts.", pt: "Só faturas recebem recibos." },
  "credit-exceeded": { en: "That's more than is left to credit.", pt: "É mais do que falta creditar." },
  "payment-exceeded": { en: "That's more than is left to pay.", pt: "É mais do que falta pagar." },
  "cancel-too-late": {
    en: "It can only be canceled on its own day. Issue a credit note instead.",
    pt: "Só pode ser anulado no próprio dia. Emita uma nota de crédito.",
  },
  "invoice-in-use": {
    en: "Cancel its credit notes and receipts first.",
    pt: "Anule primeiro as suas notas de crédito e recibos.",
  },
  "provider-other": {
    en: "Another invoicing program issued that document.",
    pt: "Outro programa de faturação emitiu esse documento.",
  },
  "provider-records-only": {
    en: "Documents are made in the invoicing program, then recorded here.",
    pt: "Os documentos são feitos no programa de faturação e depois registados aqui.",
  },
  "provider-unsupported": {
    en: "The invoicing program can't do that.",
    pt: "O programa de faturação não permite isso.",
  },
  "pdf-pending": {
    en: "The PDF is being made. Try again in a moment.",
    pt: "O PDF está a ser gerado. Tente novamente daqui a pouco.",
  },
  "provider-unavailable": {
    en: "The invoicing program isn't answering. It will be tried again.",
    pt: "O programa de faturação não responde. Será tentado novamente.",
  },
  "provider-authentication": {
    en: "The invoicing program refused its key.",
    pt: "O programa de faturação recusou a chave.",
  },
  "provider-refused": {
    en: "The invoicing program refused the document.",
    pt: "O programa de faturação recusou o documento.",
  },
  "provider-missing": {
    en: "The invoicing program doesn't have that document.",
    pt: "O programa de faturação não tem esse documento.",
  },
  "provider-conflict": {
    en: "The invoicing program needs the company's details completed first.",
    pt: "O programa de faturação precisa primeiro dos dados da empresa completos.",
  },
};

/**
 * Every word of the invoice screens, in English and European Portuguese (Portugal's legal names of the documents):
 * Title Case for labels, buttons and headings (Portuguese with its small words in lowercase), sentences for the rest.
 * Nothing here names a company.
 */
export const INVOICE_WORDS = {
  common: {
    failed: { en: "That didn't work. Please try again.", pt: "Não resultou. Tente novamente." },
    actions: { en: "Actions", pt: "Ações" },
    sortBy: { en: "Sort By", pt: "Ordenar por" },
    ascending: { en: "Ascending", pt: "Ascendente" },
    descending: { en: "Descending", pt: "Descendente" },
    saving: { en: "Saving…", pt: "A guardar…" },
    previousMonth: { en: "Previous Month", pt: "Mês Anterior" },
    nextMonth: { en: "Next Month", pt: "Mês Seguinte" },
    chooseDate: { en: "Choose a Date", pt: "Escolher uma Data" },
  },
  invoice: {
    invoices: { en: "Invoices", pt: "Faturas" },
    loadingInvoices: { en: "Loading Invoices…", pt: "A carregar Faturas…" },
    noInvoices: { en: "No Invoices Yet", pt: "Ainda sem Faturas" },
    noNumber: { en: "No Number Yet", pt: "Ainda sem Número" },
    noInvoicesText: {
      en: "Invoices, receipts and credit notes appear here once issued or recorded.",
      pt: "Faturas, recibos e notas de crédito aparecem aqui depois de emitidos ou registados.",
    },
    record: { en: "Record Invoice", pt: "Registar Fatura" },
    /** Before a document's kind: "Record Credit Note". */
    recordKind: { en: "Record", pt: "Registar" },
    recordText: {
      en: "A document made in another invoicing program: its details as printed, and its PDF.",
      pt: "Um documento feito noutro programa de faturação: os dados como estão impressos e o PDF.",
    },
    recorded: { en: "Recorded.", pt: "Registado." },
    draftSave: { en: "Save Draft", pt: "Guardar Rascunho" },
    draftSaved: { en: "Draft saved.", pt: "Rascunho guardado." },
    pdf: { en: "PDF", pt: "PDF" },
    pdfTitle: { en: "The Document's PDF", pt: "O PDF do Documento" },
    pdfHint: { en: "Drop it here, or choose it. PDF only.", pt: "Largue-o aqui, ou escolha-o. Só PDF." },
    pdfChoose: { en: "Choose PDF", pt: "Escolher PDF" },
    pdfDone: { en: "PDF uploaded.", pt: "PDF carregado." },
    pdfChosen: { en: "Chosen PDF:", pt: "PDF escolhido:" },
  },
  field: {
    number: { en: "Number", pt: "Número" },
    numberHint: { en: "As printed, like FT 2027/14.", pt: "Como está impresso, por exemplo FT 2027/14." },
    atcud: { en: "ATCUD", pt: "ATCUD" },
    kind: { en: "Type", pt: "Tipo" },
    state: { en: "State", pt: "Estado" },
    issuedOn: { en: "Date", pt: "Data" },
    total: { en: "Total", pt: "Total" },
    tax: { en: "VAT", pt: "IVA" },
    customer: { en: "Client", pt: "Cliente" },
    invalidAmount: { en: "Type an amount, like 12.50.", pt: "Escreva um valor, por exemplo 12,50." },
  },
  kind: {
    invoice: { en: "Invoice", pt: "Fatura" },
    "invoice-receipt": { en: "Invoice-Receipt", pt: "Fatura-Recibo" },
    receipt: { en: "Receipt", pt: "Recibo" },
    "credit-note": { en: "Credit Note", pt: "Nota de Crédito" },
  } satisfies Record<InvoiceKind, InvoiceText>,
  state: {
    draft: { en: "Waiting", pt: "Em Espera" },
    issued: { en: "Issued", pt: "Emitido" },
    sent: { en: "Sent", pt: "Enviado" },
    canceled: { en: "Canceled", pt: "Anulado" },
  } satisfies Record<InvoiceState, InvoiceText>,
  credit: {
    partial: { en: "Partly Credited", pt: "Parcialmente Creditado" },
    full: { en: "Credited", pt: "Creditado" },
  },
  refusal: REFUSAL,
};

/**
 * A text in the reader's language.
 *
 * @example
 * say(INVOICE_WORDS.kind["credit-note"], "pt"); // "Nota de Crédito"
 */
export function say(text: InvoiceText, locale: InvoiceLocale): string {
  return text[locale];
}

/**
 * The words of a refusal's reason (an invoice function's, or the application's own, which falls back to a generic
 * sentence).
 *
 * @example
 * explainInvoiceRefusal({ reason: "cancel-too-late" }, "en"); // "It can only be canceled on its own day. Issue a credit note instead."
 */
export function explainInvoiceRefusal({ reason }: { reason: string }, locale: InvoiceLocale): string {
  const known = (REFUSAL as Record<string, InvoiceText>)[reason];
  return known ? known[locale] : INVOICE_WORDS.common.failed[locale];
}

/**
 * The words of the PDF's drop zone (file-web-library's `FileDrop`), its upload refusals explained: a file that isn't
 * a PDF says so, any other the generic sentence.
 *
 * @example
 * <FileDrop accept="application/pdf" words={pdfDropWords("pt")} {...uploadActions} />
 */
export function pdfDropWords(locale: InvoiceLocale): FileDropWords {
  return {
    title: say(INVOICE_WORDS.invoice.pdfTitle, locale),
    hint: say(INVOICE_WORDS.invoice.pdfHint, locale),
    choose: say(INVOICE_WORDS.invoice.pdfChoose, locale),
    done: say(INVOICE_WORDS.invoice.pdfDone, locale),
    failed: say(INVOICE_WORDS.common.failed, locale),
    explain: (reason) => explainInvoiceRefusal({ reason: reason === "type" ? "file-not-pdf" : reason }, locale),
  };
}
