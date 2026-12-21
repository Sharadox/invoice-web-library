import { databaseErrorCode } from "@sharadox/database-web-library/database-error-code";
import { InvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";
import type { InvoiceRefusalReason } from "@sharadox/invoice-web-library/invoice-refusal/type";

/**
 * Runs a write whose unique violation (23505) means a refusal (`number-taken`, `file-in-use`); any other error is
 * thrown as it is.
 *
 * @example
 * await refuseConflict(() => transaction.insertInto("invoice_recorded").values(row).execute(), "number-taken");
 */
export async function refuseConflict<Result>(
  work: () => Promise<Result>,
  reason: InvoiceRefusalReason,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (databaseErrorCode(error) === "23505") throw new InvoiceRefusal(reason);
    throw error;
  }
}
