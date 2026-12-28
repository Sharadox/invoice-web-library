import { expect, test } from "vitest";
import { INVOICE_EXPRESS_ADDRESS } from "@sharadox/invoice-web-library/invoice-express-provider";
import { createTestInvoiceExpress } from "@sharadox/invoice-web-library/test-invoice-express";

const call = async (
  invoiceExpress: ReturnType<typeof createTestInvoiceExpress>,
  method: string,
  path: string,
  body?: object,
) => {
  const response = await invoiceExpress.fetch(`${INVOICE_EXPRESS_ADDRESS}${path}?api_key=test`, {
    method,
    ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}),
  });
  return { status: response.status, body: (await response.json()) as unknown };
};

const invoice = {
  invoice: {
    date: "29/03/2027",
    due_date: "29/03/2027",
    client: { name: "Ana Silva", code: "a" },
    items: [{ name: "Service", unit_price: 100, quantity: "1.000", tax: { name: "Isento" } }],
  },
};

test("the stand-in refuses what InvoiceXpress documents it refuses", async () => {
  const invoiceExpress = createTestInvoiceExpress();
  expect(await call(invoiceExpress, "POST", "/api/v3/invoices", {})).toMatchObject({ status: 422 });
  expect(
    await call(invoiceExpress, "POST", "/api/v3/invoices", { invoice: { ...invoice.invoice, items: [] } }),
  ).toMatchObject({
    status: 422,
    body: { errors: [{ error: "No items element provided" }] },
  });
  const made = await call(invoiceExpress, "POST", "/api/v3/invoices", invoice);
  const id = (made.body as { invoice: { id: number } }).invoice.id;
  expect(made).toMatchObject({ status: 201, body: { invoice: { summary: { taxes: 0, total: 100 } } } });
  expect(await call(invoiceExpress, "PUT", `/api/v3/invoices/${id}/change-state.json`, {})).toMatchObject({
    status: 422,
  });
  expect(
    await call(invoiceExpress, "PUT", `/api/v3/invoices/${id}/change-state.json`, { invoice: { state: "canceled" } }),
  ).toMatchObject({
    status: 422,
    body: { errors: [{ error: "The document can't change from draft to canceled" }] },
  });
  expect(await call(invoiceExpress, "GET", `/api/v3/invoices/${id}/pdf`)).toMatchObject({ status: 422 });
  await call(invoiceExpress, "PUT", `/api/v3/invoices/${id}/change-state.json`, { invoice: { state: "finalized" } });
  expect(
    await call(invoiceExpress, "PUT", `/api/v3/invoices/${id}/change-state.json`, { invoice: { state: "canceled" } }),
  ).toMatchObject({
    status: 422,
    body: { errors: [{ error: "The cancellation reason is a required field" }] },
  });
  expect(await call(invoiceExpress, "GET", `/api/v3/invoices/${id}/archive`)).toMatchObject({ status: 404 });
  const asked = await invoiceExpress.fetch(
    new Request(`${INVOICE_EXPRESS_ADDRESS}/api/v3/invoices/${id}?api_key=test`),
  );
  expect(await asked.json()).toMatchObject({ invoice: { id, status: "final", sequence_number: "1/A" } });
});
