"use client";
import { useMemo, useRef, useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { DateField } from "@sharadox/interface-web-library/date-field";
import { useScreenAction } from "@sharadox/interface-web-library/screen-action";
import { Select } from "@sharadox/interface-web-library/select";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { FileDrop } from "@sharadox/file-web-library/file-drop";
import { MoneyField } from "@sharadox/money-web-library/money-field";
import { createMoney } from "@sharadox/money-web-library/money";
import { explainInvoiceRefusal, INVOICE_WORDS, pdfDropWords, say } from "@sharadox/invoice-web-library/invoice-words";
import styles from "./index.module.scss";
import type { InvoiceRecordFormProperties } from "@sharadox/invoice-web-library/invoice-record-form/type";

/** The locale's number and date format. */
const FORMAT_LOCALES = { en: "en-GB", pt: "pt-PT" } as const;

/** The kinds typed in by hand here (credit notes and receipts are recorded against their invoice, by the API). */
const KINDS = ["invoice-receipt", "invoice"] as const;

/**
 * The "record an invoice" form, for documents made in another invoicing program (Sage 50c): Type, Number and ATCUD as
 * printed, Date, Total and VAT, and the PDF (dropped or chosen, uploaded with file-web-library, its name shown once
 * stored), then Record, with a
 * spinner while it saves and a notification of the result. Refused documents keep what was typed; a recorded one
 * empties the form. Record waits for the PDF; Save Draft (with `onDraftSave`) saves the figures without it and keeps
 * them shown, and a saved draft's figures (`draft`) fill the form. With `kind` (a draft's own) there is no Type to
 * choose and Record names it ("Record Credit Note").
 *
 * @example
 * <InvoiceRecordForm locale="pt" customerPartyId={party.id} currency="EUR" today="2027-03-29"
 *   createUpload={createUpload} completeUpload={completeUpload} onRecord={recordClientInvoice} />
 */
export function InvoiceRecordForm({
  locale,
  customerPartyId,
  currency,
  onRecord,
  onDraftSave,
  draft,
  today,
  createUpload,
  completeUpload,
  send,
  title,
  kind,
}: InvoiceRecordFormProperties) {
  const [pending, setPending] = useState<"record" | "draft" | null>(null);
  // Which button sent the form: both are its submit buttons, so the browser checks the fields for either.
  const intent = useRef<"record" | "draft">("record");
  // The PDF stored for this document: its id, sent with Record, and the name it was chosen with, shown.
  const [file, setFile] = useState<{ id: string; name: string } | null>(null);
  const fileId = file?.id ?? null;
  const [round, setRound] = useState(0);
  const words = useMemo(
    () => ({
      done: say(INVOICE_WORDS.invoice.recorded, locale),
      failed: say(INVOICE_WORDS.common.failed, locale),
      explain: (refusal: { reason: string }) => explainInvoiceRefusal(refusal, locale),
    }),
    [locale],
  );
  const run = useScreenAction(words);
  const formatLocale = FORMAT_LOCALES[locale];
  const amount = (data: FormData, name: string) => createMoney(Number(data.get(name)), currency);
  const recordWords = kind
    ? `${say(INVOICE_WORDS.invoice.recordKind, locale)} ${say(INVOICE_WORDS.kind[kind], locale)}`
    : say(INVOICE_WORDS.invoice.record, locale);
  return (
    <Card title={title ?? recordWords} description={say(INVOICE_WORDS.invoice.recordText, locale)}>
      <form
        key={round}
        className={styles.form}
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const sent = intent.current;
          const figures = {
            kind: kind ?? (data.get("kind") as (typeof KINDS)[number]),
            customerPartyId,
            number: String(data.get("number")),
            atcud: String(data.get("atcud")),
            issuedOn: String(data.get("issuedOn")),
            total: amount(data, "total"),
            tax: amount(data, "tax"),
          };
          setPending(sent);
          const drafting = sent === "draft";
          const kept = await run(
            drafting ? () => onDraftSave!(figures) : () => onRecord({ ...figures, fileId: fileId! }),
            say(drafting ? INVOICE_WORDS.invoice.draftSaved : INVOICE_WORDS.invoice.recorded, locale),
          );
          setPending(null);
          // A refused one and a saved draft keep what was typed; a recorded one empties the form.
          if (kept && !drafting) {
            setFile(null);
            setRound((value) => value + 1);
          }
        }}
      >
        <div className={styles.fields}>
          {!kind && (
            <Select
              label={say(INVOICE_WORDS.field.kind, locale)}
              name="kind"
              defaultValue={KINDS[0]}
              options={KINDS.map((choice) => ({ value: choice, label: say(INVOICE_WORDS.kind[choice], locale) }))}
            />
          )}
          <TextField
            label={say(INVOICE_WORDS.field.number, locale)}
            name="number"
            required
            maxLength={60}
            autoComplete="off"
            defaultValue={draft?.number}
            hint={say(INVOICE_WORDS.field.numberHint, locale)}
          />
          <TextField
            label={say(INVOICE_WORDS.field.atcud, locale)}
            name="atcud"
            required
            maxLength={60}
            autoComplete="off"
            defaultValue={draft?.atcud}
          />
          <DateField
            label={say(INVOICE_WORDS.field.issuedOn, locale)}
            name="issuedOn"
            locale={formatLocale}
            defaultValue={draft?.issuedOn ?? today}
            max={today}
            today={today}
            required
            words={{
              previousMonth: say(INVOICE_WORDS.common.previousMonth, locale),
              nextMonth: say(INVOICE_WORDS.common.nextMonth, locale),
              chooseDate: say(INVOICE_WORDS.common.chooseDate, locale),
            }}
          />
          <MoneyField
            label={say(INVOICE_WORDS.field.total, locale)}
            name="total"
            defaultValue={draft?.total}
            currency={currency}
            locale={formatLocale}
            required
            invalidError={say(INVOICE_WORDS.field.invalidAmount, locale)}
          />
          <MoneyField
            label={say(INVOICE_WORDS.field.tax, locale)}
            name="tax"
            defaultValue={draft?.tax}
            currency={currency}
            locale={formatLocale}
            required
            invalidError={say(INVOICE_WORDS.field.invalidAmount, locale)}
          />
        </div>
        <FileDrop
          className={styles.drop}
          accept="application/pdf"
          createUpload={createUpload}
          completeUpload={completeUpload}
          send={send}
          disabled={pending !== null}
          onUploaded={(stored) =>
            setFile({ id: stored.fileId, name: stored.originalName ?? say(INVOICE_WORDS.invoice.pdf, locale) })
          }
          words={pdfDropWords(locale)}
        />
        {file && (
          <p className={styles.chosen}>
            <span className={styles.soft}>{say(INVOICE_WORDS.invoice.pdfChosen, locale)}</span>
            <span className={styles.name}>{file.name}</span>
          </p>
        )}
        <div className={styles.actions}>
          {onDraftSave && (
            <Button
              type="submit"
              look="secondary"
              disabled={pending === "record"}
              pending={pending === "draft"}
              pendingLabel={say(INVOICE_WORDS.common.saving, locale)}
              onClick={() => (intent.current = "draft")}
            >
              {say(INVOICE_WORDS.invoice.draftSave, locale)}
            </Button>
          )}
          <Button
            type="submit"
            look="primary"
            disabled={!fileId || pending === "draft"}
            pending={pending === "record"}
            onClick={() => (intent.current = "record")}
            pendingLabel={say(INVOICE_WORDS.common.saving, locale)}
          >
            {recordWords}
          </Button>
        </div>
      </form>
    </Card>
  );
}
