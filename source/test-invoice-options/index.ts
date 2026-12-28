import { createMemoryInvoicingProvider } from "@sharadox/invoice-web-library/memory-provider";
import type { InvoiceEvent, InvoiceOptions } from "@sharadox/invoice-web-library/invoice-options/type";
import type { TestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database/type";

/**
 * Invoice options for tests: euros with prices including tax in Lisbon, the memory provider, every client "Ana
 * Silva", the test database's file storage, a clock at 2027-03-29 10:00 UTC, and the events kept in `events`; anything
 * given replaces its default.
 *
 * @example
 * const options = createTestInvoiceOptions(memory);
 * await issueInvoice(memory.database, plan, options);
 */
export function createTestInvoiceOptions(
  memory: Pick<TestInvoiceDatabase, "files">,
  overrides: Partial<InvoiceOptions> = {},
): InvoiceOptions & { events: InvoiceEvent[] } {
  const events: InvoiceEvent[] = [];
  return {
    configuration: { currency: "EUR", pricesIncludeTax: true, timeZone: "Europe/Lisbon" },
    provider: createMemoryInvoicingProvider(),
    readCustomer: async (partyId) => ({ code: partyId, name: "Ana Silva", email: "ana@example.com" }),
    files: { fileStorage: memory.files.fileStorage, branch: memory.files.branch, area: memory.files.area },
    now: () => new Date("2027-03-29T10:00:00Z"),
    onEvent: (event) => {
      events.push(event);
    },
    events,
    ...overrides,
  };
}
