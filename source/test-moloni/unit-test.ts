import { expect, test } from "vitest";
import { MOLONI_ADDRESS } from "@sharadox/invoice-web-library/moloni-grant";
import { createTestMoloni } from "@sharadox/invoice-web-library/test-moloni";

const post = (moloni: ReturnType<typeof createTestMoloni>, path: string, body: object, query = "json=true") =>
  moloni.fetch(`${MOLONI_ADDRESS}/${path}/?access_token=access-1&${query}`, {
    method: "POST",
    body: JSON.stringify(body),
  });

test("the stand-in answers Moloni's documented errors", async () => {
  const moloni = createTestMoloni();
  expect(await (await post(moloni, "customers/insert", { vat: "999999990" })).json()).toContainEqual({
    code: "1 name",
    description: "Field 'name' is required",
  });
  expect(await (await post(moloni, "invoices/insert", {})).json()).toEqual([
    { code: "1 date", description: "Field 'date' is required" },
    { code: "1 document_set_id", description: "Field 'document_set_id' is required" },
    { code: "1 customer_id", description: "Field 'customer_id' is required" },
    { code: "1 products", description: "Field 'products' is required" },
  ]);
  expect(
    await (
      await post(moloni, "creditNotes/insert", {
        date: "2027-03-29",
        document_set_id: 1,
        customer_id: 1,
        products: [{ qty: 1, price: 1, taxes: [] }],
      })
    ).json(),
  ).toEqual([{ code: "1 associated_documents", description: "Field 'associated_documents' is required" }]);
  const receipt = await (
    await post(moloni, "receipts/insert", { date: "2027-03-29", document_set_id: 1, customer_id: 1, net_value: 10 })
  ).json();
  expect(moloni.documents.get(receipt.document_id)).toMatchObject({ ourReference: "", status: 0, gross: 10 });
  expect((await post(moloni, "nothing/insert", {})).status).toBe(404);
  expect(
    await (
      await moloni.fetch(`${MOLONI_ADDRESS}/invoices/getOne/?access_token=old&json=true`, { method: "POST" })
    ).json(),
  ).toMatchObject({
    error: "invalid_request",
  });
  expect((await post(moloni, "invoices/delete", {})).status).toBe(404);
  expect(await (await post(moloni, "invoices/getOne", {}, "json=false")).json()).toEqual(["1 json"]);
  const asked = new Request(`${MOLONI_ADDRESS}/invoices/getOne/?access_token=access-1&json=true`);
  expect(await (await moloni.fetch(asked)).json()).toEqual({});
  expect(moloni.requests.at(-1)).toMatchObject({ method: "GET", url: `${MOLONI_ADDRESS}/invoices/getOne/?json=true` });
});

test("the stand-in's grant refuses wrong clients, codes and refresh tokens", async () => {
  const moloni = createTestMoloni();
  const grant = async (query: string) => (await moloni.fetch(`${MOLONI_ADDRESS}/grant/?${query}`)).json();
  expect(await grant("grant_type=authorization_code&client_id=developer&client_secret=wrong")).toMatchObject({
    error: "invalid_client",
  });
  expect(await grant("grant_type=authorization_code&client_id=developer&client_secret=secret&code=old")).toMatchObject({
    error: "invalid_grant",
  });
  expect(
    await grant("grant_type=refresh_token&client_id=developer&client_secret=secret&refresh_token=old"),
  ).toMatchObject({ error: "invalid_grant" });
  expect(
    await grant("grant_type=refresh_token&client_id=developer&client_secret=secret&refresh_token=refresh-1"),
  ).toMatchObject({
    access_token: "access-2",
  });
  expect(moloni.requests.at(-1)).toMatchObject({
    method: "GET",
    url: `${MOLONI_ADDRESS}/grant/?grant_type=refresh_token&client_id=developer`,
  });
});
