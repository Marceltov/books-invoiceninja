import { expect, it } from "vitest";
import { postedLines } from "./securo.ts";
import { fakeFetch } from "./testing/fetch.ts";
import { testRuntime } from "./testing/runtime.ts";

it("reads every page of the account's posted lines, with the token, from the start date", async () => {
  const rt = testRuntime();
  const items = Array.from({ length: 501 }, (_, i) => ({
    id: `t${i}`,
    date: "2026-10-12",
    amount: i === 0 ? "-12.50" : 1,
    type: i === 0 ? "debit" : "credit",
    currency: "EUR",
    status: "posted",
    payee: " Hetzner ",
    description: "Rechnung",
    notes: null,
  }));
  const f = fakeFetch((c) => {
    const page = Number(new URL(c.url).searchParams.get("page"));
    return Response.json({ items: items.slice((page - 1) * 500, page * 500), total: items.length });
  });
  rt.fetch = f.fetch;
  const lines = await postedLines(rt, "biz-acme");
  expect(lines).toHaveLength(501);
  expect(lines[0]).toEqual({
    id: "t0",
    date: "2026-10-12",
    amount: 12.5,
    type: "debit",
    currency: "EUR",
    payee: "Hetzner",
    description: "Rechnung",
    notes: "",
  });
  const q = new URL(f.calls[0]!.url).searchParams;
  expect(Object.fromEntries(q)).toMatchObject({
    account_id: "5b0c2f5e-8f3a-4f8e-9b1a-1d2c3e4f5a6b",
    status: "posted",
    from: "2026-10-05",
    tags: "biz-acme",
    workspace_only: "true",
  });
  expect(f.calls[0]!.headers.authorization).toBe("Bearer sct_test");
  expect(f.calls).toHaveLength(2);
});

it("fails on a line it can't read, rather than guessing", async () => {
  const rt = testRuntime();
  rt.fetch = fakeFetch(() => Response.json({ items: [{ id: "x", date: "2026-10-12", amount: "zwölf", type: "debit" }], total: 1 })).fetch;
  await expect(postedLines(rt)).rejects.toThrow(/without an amount/);
});
