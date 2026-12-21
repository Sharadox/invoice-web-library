import { expect, test } from "vitest";
import { explainInvoiceRefusal, INVOICE_WORDS, pdfDropWords, say } from "@sharadox/invoice-web-library/invoice-words";

test("every word is in both languages", () => {
  const walk = (value: object): void => {
    for (const entry of Object.values(value)) {
      if ("en" in entry) {
        expect(entry.en.length).toBeGreaterThan(0);
        expect(entry.pt.length).toBeGreaterThan(0);
      } else walk(entry);
    }
  };
  walk(INVOICE_WORDS);
  expect(say(INVOICE_WORDS.kind["credit-note"], "pt")).toBe("Nota de Crédito");
});

test("every refusal has its sentence; others fall back", () => {
  for (const reason of Object.keys(INVOICE_WORDS.refusal))
    expect(explainInvoiceRefusal({ reason }, "en")).not.toBe(INVOICE_WORDS.common.failed.en);
  expect(explainInvoiceRefusal({ reason: "rate-limited" }, "pt")).toBe("Não resultou. Tente novamente.");
});

test("the PDF drop zone's words explain a file that isn't a PDF", () => {
  const words = pdfDropWords("en");
  expect(words.choose).toBe("Choose PDF");
  expect(words.explain("type")).toBe("The file must be a PDF.");
  expect(words.explain("size")).toBe("That didn't work. Please try again.");
});
