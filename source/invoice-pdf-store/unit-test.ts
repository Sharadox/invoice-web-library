import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestPdf } from "@sharadox/file-web-library/test-pdf";
import { createMoney } from "@sharadox/money-web-library/money";
import { planInvoice } from "@sharadox/invoice-web-library/invoice-plan";
import { storeInvoicePdf } from "@sharadox/invoice-web-library/invoice-pdf-store";
import { createTestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database";
import { createTestInvoiceOptions } from "@sharadox/invoice-web-library/test-invoice-options";
import type { TestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database/type";

let memory: TestInvoiceDatabase;
beforeAll(async () => {
  memory = await createTestInvoiceDatabase();
});
afterAll(() => memory.close());

const plan = {
  kind: "invoice" as const,
  customerPartyId: "0193f1d2-0000-7000-8000-000000000001",
  lines: [{ description: "Armchair", quantity: 1, unitAmount: createMoney(12300, "EUR"), taxRateBasisPoints: 2300 }],
};

test("a PDF is checked, its file and link stored, then its object", async () => {
  const invoiceId = await planInvoice(memory.database, plan, createTestInvoiceOptions(memory));
  const fileId = await storeInvoicePdf(memory.files, invoiceId, createTestPdf());
  expect(
    await memory.database
      .selectFrom("invoice_file")
      .select("file_id")
      .where("invoice_id", "=", invoiceId)
      .executeTakeFirst(),
  ).toEqual({
    file_id: fileId,
  });
  expect(memory.storage.objects.get(`development/platform/invoice/${fileId}.pdf`)!.contentType).toBe("application/pdf");
});

test("what isn't a safe PDF is refused; a storage that fails leaves nothing", async () => {
  const invoiceId = await planInvoice(memory.database, plan, createTestInvoiceOptions(memory));
  await expect(storeInvoicePdf(memory.files, invoiceId, new TextEncoder().encode("<html>"))).rejects.toMatchObject({
    reason: "file-not-pdf",
  });
  await expect(
    storeInvoicePdf(memory.files, invoiceId, createTestPdf({ objects: ["<< /S /JavaScript /JS (app.alert(1)) >>"] })),
  ).rejects.toMatchObject({ reason: "file-not-pdf" });
  const broken = {
    ...memory.files,
    fileStorage: { ...memory.storage, put: async () => Promise.reject(new Error("S3 down")) },
  };
  await expect(storeInvoicePdf(broken, invoiceId, createTestPdf())).rejects.toThrow("S3 down");
  expect(
    await memory.database.selectFrom("invoice_file").select("id").where("invoice_id", "=", invoiceId).execute(),
  ).toEqual([]);
});
