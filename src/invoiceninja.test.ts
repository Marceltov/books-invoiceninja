import { describe, expect, it } from "vitest";
import { allowed, api } from "./invoiceninja.ts";
import { fakeFetch } from "./testing/fetch.ts";
import { testRuntime } from "./testing/runtime.ts";

describe("api", () => {
  // Like Invoice Ninja: the current company answers a POST; a GET is read as a company id and fails.
  const currentCompany = (c: { method: string; url: string; headers: Record<string, string> }) =>
    c.url.endsWith("/companies/current") && c.method !== "POST"
      ? Response.json({ message: "No query results for model [App\\Models\\Company]." }, { status: 400 })
      : Response.json({ data: { id: c.headers["x-api-token"] === "in_acme" ? "id-acme" : "id-globex" } });

  it("checks each token's company once, before its first call", async () => {
    const rt = testRuntime();
    const f = fakeFetch(currentCompany);
    rt.fetch = f.fetch;
    await api(rt, "acme", "GET", "/bank_integrations?per_page=100");
    await api(rt, "acme", "GET", "/bank_integrations?per_page=100");
    await api(rt, "globex", "GET", "/bank_integrations?per_page=100");
    expect(f.calls.map((c) => c.headers["x-api-token"])).toEqual(["in_acme", "in_acme", "in_acme", "in_globex", "in_globex"]);
    expect(f.calls[0]!.url).toBe("https://invoices.test/api/v1/companies/current");
    expect(f.calls[0]!.method).toBe("POST");
  });

  it("stops when a token belongs to the other company", async () => {
    const rt = testRuntime();
    rt.fetch = fakeFetch((c) => (c.method === "POST" ? Response.json({ data: { id: "id-globex" } }) : currentCompany(c))).fetch;
    await expect(api(rt, "acme", "GET", "/bank_integrations?per_page=100")).rejects.toThrow(/belongs to company id-globex, not id-acme/);
  });

  it("makes no call it doesn't list", async () => {
    const rt = testRuntime();
    expect(allowed("GET", "/clients", undefined)).toBe(false);
    expect(allowed("POST", "/companies/current", undefined)).toBe(true);
    expect(allowed("POST", "/companies/current", { name: "x" })).toBe(false);
    expect(allowed("GET", "/companies/current", undefined)).toBe(false);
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
