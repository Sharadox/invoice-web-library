// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@sharadox/interface-web-library/toast";
import { createMoney } from "@sharadox/money-web-library/money";
import { InvoiceRecordForm } from "@sharadox/invoice-web-library/invoice-record-form";
import type { StoredFile } from "@sharadox/file-web-library/file-record/type";
import type { InvoiceRecordFormProperties } from "@sharadox/invoice-web-library/invoice-record-form/type";

afterEach(cleanup);

const address = { url: "https://bucket.invalid/k", method: "PUT" as const, headers: {} };

const form = (properties: Partial<InvoiceRecordFormProperties>) =>
  render(
    <ToastProvider label="Communications" dismissLabel="Dismiss">
      <InvoiceRecordForm
        locale="en"
        customerPartyId="p"
        currency="EUR"
        today="2027-03-29"
        onRecord={vi.fn(async () => null)}
        createUpload={async () => ({ created: true, uploadId: "u", address, expiresAt: new Date(0) })}
        completeUpload={async () => ({ completed: true, file: { fileId: "f" } as StoredFile })}
        send={async () => true}
        {...properties}
      />
    </ToastProvider>,
  );

const fill = async (number: string) => {
  fireEvent.change(screen.getByRole("textbox", { name: /Number/ }), { target: { value: number } });
  fireEvent.change(screen.getByRole("textbox", { name: "ATCUD" }), { target: { value: "JJ37GTBF-14" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Total" }), { target: { value: "123.00" } });
  fireEvent.change(screen.getByRole("textbox", { name: "VAT" }), { target: { value: "23" } });
  await act(async () =>
    fireEvent.change(screen.getByLabelText("Choose PDF", { selector: "input" }), {
      target: { files: [new File(["%PDF-"], "FR 14.pdf", { type: "application/pdf" })] },
    }),
  );
};

test("records the document typed with its PDF, says so, and empties the form", async () => {
  const onRecord = vi.fn(async () => null);
  form({ onRecord });
  expect(screen.getByRole("heading", { name: "Record Invoice" })).toBeTruthy();
  const record = screen.getByRole("button", { name: "Record Invoice" }) as HTMLButtonElement;
  expect(record.disabled).toBe(true);
  await fill("FR 2027/14");
  expect(record.disabled).toBe(false);
  await act(async () => fireEvent.click(record));
  expect(onRecord).toHaveBeenCalledWith({
    kind: "invoice-receipt",
    customerPartyId: "p",
    number: "FR 2027/14",
    atcud: "JJ37GTBF-14",
    issuedOn: "2027-03-29",
    total: createMoney(12300, "EUR"),
    tax: createMoney(2300, "EUR"),
    fileId: "f",
  });
  expect(screen.getByText("Recorded.")).toBeTruthy();
  expect((screen.getByRole("textbox", { name: /Number/ }) as HTMLInputElement).value).toBe("");
});

test("keeps what was typed and says why when refused, in Portuguese", async () => {
  const onRecord = vi.fn(async () => ({ reason: "number-taken" }));
  form({ onRecord, locale: "pt", title: "Registar Documento" });
  expect(screen.getByRole("heading", { name: "Registar Documento" })).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox", { name: /Número/ }), { target: { value: "FT 1" } });
  fireEvent.change(screen.getByRole("textbox", { name: "ATCUD" }), { target: { value: "A-1" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Total" }), { target: { value: "12,30" } });
  fireEvent.change(screen.getByRole("textbox", { name: "IVA" }), { target: { value: "2,30" } });
  await act(async () =>
    fireEvent.change(screen.getByLabelText("Escolher PDF", { selector: "input" }), {
      target: { files: [new File(["%PDF-"], "FT 1.pdf", { type: "application/pdf" })] },
    }),
  );
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Registar Fatura" })));
  await act(async () => {});
  expect(onRecord).toHaveBeenCalledWith(expect.objectContaining({ total: createMoney(1230, "EUR"), number: "FT 1" }));
  expect(screen.getByText("Outro documento tem esse número.")).toBeTruthy();
  expect((screen.getByRole("textbox", { name: /Número/ }) as HTMLInputElement).value).toBe("FT 1");
});

test("saves a draft without the PDF, says so and empties the form; Record still waits for the PDF", async () => {
  const onDraftSave = vi.fn(async () => null);
  const onRecord = vi.fn(async () => null);
  form({ onDraftSave, onRecord });
  expect((screen.getByRole("button", { name: "Record Invoice" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: /Number/ }), { target: { value: "FR 2027/14" } });
  fireEvent.change(screen.getByRole("textbox", { name: "ATCUD" }), { target: { value: "JJ37GTBF-14" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Total" }), { target: { value: "123.00" } });
  fireEvent.change(screen.getByRole("textbox", { name: "VAT" }), { target: { value: "23" } });
  const save = screen.getByRole("button", { name: "Save Draft" }) as HTMLButtonElement;
  expect(save.disabled).toBe(false);
  await act(async () => fireEvent.click(save));
  expect(onDraftSave).toHaveBeenCalledWith({
    kind: "invoice-receipt",
    customerPartyId: "p",
    number: "FR 2027/14",
    atcud: "JJ37GTBF-14",
    issuedOn: "2027-03-29",
    total: createMoney(12300, "EUR"),
    tax: createMoney(2300, "EUR"),
  });
  expect(onRecord).not.toHaveBeenCalled();
  expect(screen.getByText("Draft saved.")).toBeTruthy();
  expect((screen.getByRole("textbox", { name: /Number/ }) as HTMLInputElement).value).toBe("");
});

test("a saved draft's figures fill the form; a refused draft keeps what was typed, in Portuguese", async () => {
  const onDraftSave = vi.fn(async () => ({ reason: "number-invalid" }));
  const onRecord = vi.fn(async () => null);
  form({
    onDraftSave,
    onRecord,
    locale: "pt",
    draft: {
      number: "FR 2027/15",
      atcud: "JJ37GTBF-15",
      issuedOn: "2027-03-28",
      total: createMoney(1230, "EUR"),
      tax: createMoney(230, "EUR"),
    },
  });
  expect((screen.getByRole("textbox", { name: /Número/ }) as HTMLInputElement).value).toBe("FR 2027/15");
  expect((screen.getByRole("textbox", { name: "ATCUD" }) as HTMLInputElement).value).toBe("JJ37GTBF-15");
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Guardar Rascunho" })));
  await act(async () => {});
  expect(onDraftSave).toHaveBeenCalledWith(
    expect.objectContaining({ number: "FR 2027/15", issuedOn: "2027-03-28", total: createMoney(1230, "EUR") }),
  );
  expect((screen.getByRole("textbox", { name: /Número/ }) as HTMLInputElement).value).toBe("FR 2027/15");
  await act(async () =>
    fireEvent.change(screen.getByLabelText("Escolher PDF", { selector: "input" }), {
      target: { files: [new File(["%PDF-"], "FR 15.pdf", { type: "application/pdf" })] },
    }),
  );
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Registar Fatura" })));
  expect(onRecord).toHaveBeenCalledWith(expect.objectContaining({ number: "FR 2027/15", fileId: "f" }));
});

test("without onDraftSave, no Save Draft", () => {
  form({});
  expect(screen.queryByRole("button", { name: "Save Draft" })).toBeNull();
});
