import { expect, test } from "vitest";
import { refuseConflict } from "@sharadox/invoice-web-library/conflict-refuse";

test("a unique violation is the refusal; anything else is thrown as it is", async () => {
  expect(await refuseConflict(async () => 1, "number-taken")).toBe(1);
  await expect(
    refuseConflict(
      async () => Promise.reject(Object.assign(new Error("duplicate"), { code: "23505" })),
      "number-taken",
    ),
  ).rejects.toMatchObject({ name: "InvoiceRefusal", reason: "number-taken" });
  await expect(
    refuseConflict(async () => Promise.reject(Object.assign(new Error("check"), { code: "23514" })), "number-taken"),
  ).rejects.toThrow("check");
});
