import { describe, expect, it } from "vitest";
import { allowed, api } from "./invoiceninja.ts";
import { fakeFetch } from "./testing/fetch.ts";
import { testRuntime } from "./testing/runtime.ts";

describe("api", () => {
  it("checks each token's company once, before its first call", async () => {
    const rt = testRuntime();
    const f = fakeFetch((c) => Response.json({ data: { id: c.headers["x-api-token"] === "in_acme" ? "id-acme" : "id-globex" } }));
    rt.fetch = f.fetch;
    await api(rt, "acme", "GET", "/companies/current");
    await api(rt, "acme", "GET", "/companies/current");
    await api(rt, "globex", "GET", "/companies/current");
    expect(f.calls.map((c) => c.headers["x-api-token"])).toEqual(["in_acme", "in_acme", "in_acme", "in_globex", "in_globex"]);
    expect(f.calls[0]!.url).toBe("https://invoices.test/api/v1/companies/current");
  });

  it("stops when a token belongs to the other company", async () => {
    const rt = testRuntime();
    rt.fetch = fakeFetch(() => Response.json({ data: { id: "id-globex" } })).fetch;
    await expect(api(rt, "acme", "GET", "/companies/current")).rejects.toThrow(/belongs to company id-globex, not id-acme/);
  });

  it("makes no call it doesn't list", async () => {
    const rt = testRuntime();
    expect(allowed("GET", "/clients", undefined)).toBe(false);
    expect(allowed("GET", "/expenses?filter=INV-1&per_page=100", undefined)).toBe(true);
    expect(allowed("GET", "/expenses?filter=INV-1&per_page=100&status=deleted", undefined)).toBe(false);
    expect(allowed("GET", "/bank_transactions?date_range=2026-10-12,2026-10-12&status=active&per_page=100", undefined)).toBe(true);
    const bt = { bank_integration_id: "b", amount: 1, date: "2026-10-12", base_type: "DEBIT", description: "d", participant_name: "p" };
    expect(allowed("POST", "/bank_transactions", bt)).toBe(true);
    expect(allowed("POST", "/bank_transactions", { ...bt, expense_id: "e" })).toBe(false);
    expect(allowed("GET", "/invoices?number=AC-RE-2026-0009", undefined)).toBe(true);
    expect(allowed("POST", "/bank_transactions/match", { transactions: [{ id: "t", expense_id: "e" }] })).toBe(true);
    expect(allowed("POST", "/bank_transactions/match", { transactions: [{ id: "t", invoice_ids: "i" }] })).toBe(true);
    expect(
      allowed("POST", "/bank_transactions/match", {
        transactions: [
          { id: "t", invoice_ids: "i" },
          { id: "u", invoice_ids: "j" },
        ],
      }),
    ).toBe(false);
    expect(allowed("POST", "/bank_transactions/match", { transactions: [{ id: "t", payment_id: "p" }] })).toBe(false);
    expect(allowed("POST", "/bank_transactions/match", { transactions: [{ id: "t", vendor_id: "v", ninja_category_id: "c" }] })).toBe(false);
    const upload = new FormData();
    upload.set("_method", "PUT");
    upload.append("documents[]", new Blob(["x"]), "a.pdf");
    expect(allowed("POST", "/edocument/upload", upload)).toBe(true);
    upload.set("send_email", "true");
    expect(allowed("POST", "/edocument/upload", upload)).toBe(false);
    expect(allowed("POST", "/invoices/bulk", { action: "email", ids: ["x"] })).toBe(false);
    await expect(api(rt, "acme", "DELETE", "/expenses/x")).rejects.toThrow(/not a call/);
  });
});
