// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { InvoiceTable } from "@sharadox/invoice-web-library/invoice-table";
import type { InvoiceTableProperties } from "@sharadox/invoice-web-library/invoice-table/type";
import type { InvoiceSummary } from "@sharadox/invoice-web-library/invoice/type";

afterEach(cleanup);

const base: InvoiceSummary = {
  id: "a",
  kind: "invoice-receipt",
  state: "sent",
  origin: "invoice-express",
  providerIdentifier: "invoice-express",
  customerPartyId: "p",
  total: createMoney(12300, "EUR"),
  tax: createMoney(2300, "EUR"),
  issuedOn: "2027-03-29",
  number: "FR 2027/14",
  atcud: "JJ37GTBF-14",
  externalId: "1",
  permalinkToken: "t",
  fileId: null,
  recordedDraft: null,
  creditedInvoiceId: null,
  paidInvoiceId: null,
  credited: createMoney(2300, "EUR"),
  creditState: "partial",
  canceledReason: null,
  createdAt: new Date(0),
};
const DRAFT: InvoiceSummary = {
  ...base,
  id: "b",
  kind: "invoice",
  state: "draft",
  number: null,
  credited: createMoney(0, "EUR"),
  creditState: "none",
};

const table = (properties: Partial<InvoiceTableProperties>) => (
  <InvoiceTable
    locale="en"
    invoices={Promise.resolve({ items: [base, DRAFT], nextCursor: null })}
    readInvoicePage={vi.fn()}
    invoiceHref={({ id }) => `/en/invoice/${id}`}
    {...properties}
  />
);

test("shows each document, its number a link, with its type, date, total and state", async () => {
  await act(async () => render(table({ customerName: () => "Ana Silva" })));
  expect(screen.getAllByRole("link", { name: "FR 2027/14" })[0]!.getAttribute("href")).toBe("/en/invoice/a");
  expect(screen.getAllByText("Invoice-Receipt").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Ana Silva").length).toBeGreaterThan(0);
  expect(screen.getAllByText("29 Mar 2027").length).toBeGreaterThan(0);
  expect(screen.getAllByText("€123.00").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Sent").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Partly Credited").length).toBeGreaterThan(0);
  // A draft's number says it has none yet, never its state again (a phone's card shows both).
  expect(screen.getAllByRole("link", { name: "No Number Yet" }).length).toBeGreaterThan(0);
  expect(screen.queryAllByRole("link", { name: "Waiting" })).toEqual([]);
});

test("in Portuguese, without a client column", async () => {
  await act(async () => render(table({ locale: "pt", caption: "Faturas da Ana" })));
  expect(screen.getAllByText("Fatura-Recibo").length).toBeGreaterThan(0);
  expect(screen.queryByText("Cliente")).toBeNull();
  expect(screen.getAllByText("Parcialmente Creditado").length).toBeGreaterThan(0);
  expect(screen.getAllByRole("link", { name: "Ainda sem Número" }).length).toBeGreaterThan(0);
});

test("while the first page is on its way, skeleton rows; with none, the empty state", async () => {
  render(table({ invoices: new Promise(() => {}), locale: "pt" }));
  expect(screen.getAllByRole("status", { name: "A carregar Faturas…" }).length).toBeGreaterThan(0);
  cleanup();
  await act(async () =>
    render(
      table({ invoices: Promise.resolve({ items: [], nextCursor: null }), addAction: <button>Record Invoice</button> }),
    ),
  );
  expect(screen.getByRole("heading", { name: "No Invoices Yet" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Record Invoice" })).toBeTruthy();
});
