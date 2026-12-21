import type { Kysely } from "kysely";
import type { z } from "zod";
import type { InvoiceFileDatabase } from "@sharadox/invoice-web-library/test-invoice-database/type";

/** The four ways of an Action in the account system. */
export type InvoiceOperationWay = "create" | "read" | "write" | "delete";

/**
 * One operation an API (and an agent) can call, declared once: its name (`<object>-<verb>`, served at
 * `/api/<object>/<verb>`), the way of the Action it needs (the application picks the Action: `invoice`, or a client's
 * `own-work` for reading their own), what it does, its input and output schemas, and what runs it with the parsed
 * input.
 */
export interface InvoiceOperation<Input extends z.ZodType = z.ZodType, Output extends z.ZodType = z.ZodType> {
  name: string;
  way: InvoiceOperationWay;
  description: string;
  input: Input;
  output: Output;
  run: (database: Kysely<InvoiceFileDatabase>, input: z.infer<Input>) => Promise<z.infer<Output>>;
}
