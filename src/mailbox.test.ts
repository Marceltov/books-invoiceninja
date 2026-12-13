import { expect, it } from "vitest";
import { addressedTo } from "./mailbox.ts";

it("takes only mail that names the address itself", () => {
  const a = "invoices@example.com";
  expect(addressedTo({ to: [{ address: "Invoices@Example.com" }] }, a)).toBe(true);
  expect(addressedTo({ to: [{ address: "someone@example.com" }], cc: [{ address: a }] }, a)).toBe(true);
  expect(addressedTo({ to: [{ address: "x.invoices@example.com" }] }, a)).toBe(false);
  expect(addressedTo({ to: [{ address: "invoices@example.com.evil.test" }] }, a)).toBe(false);
  expect(addressedTo(undefined, a)).toBe(false);
});
