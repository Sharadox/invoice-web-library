"use client";
import { Suspense, use } from "react";
import { DataTable } from "@sharadox/interface-web-library/data-table";
import { EmptyState } from "@sharadox/interface-web-library/empty-state";
import { usePagedList } from "@sharadox/interface-web-library/paged-list";
import { StatusBadge } from "@sharadox/interface-web-library/status-badge";
import { formatMoney } from "@sharadox/money-web-library/money-format";
import { INVOICE_WORDS, say } from "@sharadox/invoice-web-library/invoice-words";
import type { DataTableColumn } from "@sharadox/interface-web-library/data-table/type";
import type { StatusTone } from "@sharadox/interface-web-library/status-badge/type";
import type { Page } from "@sharadox/interface-web-library/page/type";
import type { InvoiceTableProperties } from "@sharadox/invoice-web-library/invoice-table/type";
import type { InvoiceLocale } from "@sharadox/invoice-web-library/invoice-words/type";
import type { InvoiceState, InvoiceSummary } from "@sharadox/invoice-web-library/invoice/type";

type Shown = Omit<InvoiceTableProperties, "invoices"> & { page: Page<InvoiceSummary> | undefined };

/** Each state's badge tone. */
const TONES: Record<InvoiceState, StatusTone> = {
  draft: "warning",
  issued: "accent",
  sent: "success",
  canceled: "danger",
};

/** The locale's number format. */
const FORMAT_LOCALES: Record<InvoiceLocale, string> = { en: "en-GB", pt: "pt-PT" };

/** A date as the locale writes it. */
const writeDate = (iso: string, locale: InvoiceLocale) =>
  new Intl.DateTimeFormat(FORMAT_LOCALES[locale], { dateStyle: "medium", timeZone: "UTC" }).format(new Date(iso));

/** The table, with its rows or (still on their way) skeleton rows. */
function InvoiceRows({ locale, page, readInvoicePage, invoiceHref, customerName, caption, addAction }: Shown) {
  const list = usePagedList(page, readInvoicePage, ({ id }) => id);
  const columns: DataTableColumn<InvoiceSummary>[] = [
    {
      key: "number",
      label: say(INVOICE_WORDS.field.number, locale),
      cell: ({ number }) => number ?? say(INVOICE_WORDS.invoice.noNumber, locale),
    },
    {
      key: "kind",
      label: say(INVOICE_WORDS.field.kind, locale),
      cell: ({ kind }) => say(INVOICE_WORDS.kind[kind], locale),
    },
    ...(customerName
      ? [{ key: "customer", label: say(INVOICE_WORDS.field.customer, locale), cell: customerName }]
      : []),
    {
      key: "issuedOn",
      label: say(INVOICE_WORDS.field.issuedOn, locale),
      cell: ({ issuedOn }) => writeDate(issuedOn, locale),
    },
    {
      key: "total",
      label: say(INVOICE_WORDS.field.total, locale),
      cell: ({ total }) => formatMoney(total, FORMAT_LOCALES[locale]),
    },
    {
      key: "state",
      label: say(INVOICE_WORDS.field.state, locale),
      cell: ({ state, creditState }) => (
        <>
          <StatusBadge tone={TONES[state]}>{say(INVOICE_WORDS.state[state], locale)}</StatusBadge>
          {creditState !== "none" && (
            <StatusBadge tone="neutral">{say(INVOICE_WORDS.credit[creditState], locale)}</StatusBadge>
          )}
        </>
      ),
    },
  ];
  return (
    <DataTable
      caption={caption ?? say(INVOICE_WORDS.invoice.invoices, locale)}
      columns={columns}
      rows={list.items}
      identify={({ id }) => id}
      primary="number"
      rowHref={invoiceHref}
      loading={list.loading}
      sentinel={list.sentinel}
      words={{
        actions: say(INVOICE_WORDS.common.actions, locale),
        loading: say(INVOICE_WORDS.invoice.loadingInvoices, locale),
        sortBy: say(INVOICE_WORDS.common.sortBy, locale),
        ascending: say(INVOICE_WORDS.common.ascending, locale),
        descending: say(INVOICE_WORDS.common.descending, locale),
      }}
      empty={
        <EmptyState
          compact
          title={say(INVOICE_WORDS.invoice.noInvoices, locale)}
          description={say(INVOICE_WORDS.invoice.noInvoicesText, locale)}
          action={addAction}
        />
      }
    />
  );
}

/** The table once the first page is there. */
function LoadedInvoices({ invoices, ...properties }: InvoiceTableProperties) {
  return <InvoiceRows {...properties} page={use(invoices)} />;
}

/**
 * Documents in a table (cards on a phone): Number (a link to the document; a draft, without one yet, says No Number Yet), Type, Client
 * (when `customerName` is given), Date, Total and State (with Credited or Partly Credited), a page at a time as the
 * list's end nears. Skeleton rows while the first page is on its way; an empty state with `addAction` when there is
 * none.
 *
 * @example
 * <InvoiceTable locale="pt" invoices={listInvoices(database, {}, "EUR")} readInvoicePage={readInvoicePage}
 *   invoiceHref={({ id }) => `/pt/invoice/${id}`} customerName={({ customerPartyId }) => names[customerPartyId]} />
 */
export function InvoiceTable(properties: InvoiceTableProperties) {
  return (
    <Suspense fallback={<InvoiceRows {...properties} page={undefined} />}>
      <LoadedInvoices {...properties} />
    </Suspense>
  );
}
