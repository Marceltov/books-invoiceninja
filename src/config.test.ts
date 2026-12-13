import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, routerConfigured, syncConfigured, VARIABLES } from "./config.ts";
import { TEST_ENV } from "./testing/runtime.ts";

describe("loadConfig", () => {
  it("reads every setting, the companies in their order", () => {
    const c = loadConfig(TEST_ENV);
    expect(c).toMatchObject({
      invoiceNinjaUrl: "https://invoices.test",
      bankAccount: "Main account",
      startDate: "2026-10-05",
      imap: { host: "imap.example.com", port: 993, folder: "INBOX", address: "invoices@example.com" },
      sender: { name: "Amazon", dkimDomains: ["amazon.de", "amazon.com"], routeFields: ["order", "buyer"] },
      dataDir: "/data",
      port: 8080,
    });
    expect(Object.keys(c.companies)).toEqual(["acme", "globex"]);
    expect(c.companies.acme).toMatchObject({ key: "acme", label: "Acme", companyId: "id-acme", po: "AC", tag: "biz-acme", token: "in_acme" });
    expect(c.companies.globex!).toMatchObject({ key: "globex", label: "Globex", companyId: "id-globex", po: "GX", tag: "biz-globex" });
    expect("Rechnung AC-RE-2026-0009 danke".match(c.companies.acme!.invoicePattern!)).toEqual(["AC-RE-2026-0009"]);
    expect("RE GX-RE-2026-0001".match(c.companies.globex!.invoicePattern!)).toEqual(["GX-RE-2026-0001"]);
    expect(c.sender.payee.test("AMZN Mktp DE")).toBe(true);
  });

  it("puts decided mail below the sender's name unless its folders are set", () => {
    expect(loadConfig(TEST_ENV).imap.folders).toEqual({ booked: "Amazon/Booked", unclear: "Amazon/Unclear", rejected: "Amazon/Rejected" });
    const set = loadConfig({ ...TEST_ENV, BOOKS_IMAP_BOOKED_FOLDER: "Amazon/Gebucht", BOOKS_IMAP_REJECTED_FOLDER: "Spam/Amazon" });
    expect(set.imap.folders).toEqual({ booked: "Amazon/Gebucht", unclear: "Amazon/Unclear", rejected: "Spam/Amazon" });
  });

  it("takes another sender, routed by one field", () => {
    const c = loadConfig({ ...TEST_ENV, BOOKS_SENDER_NAME: "Supplier", BOOKS_SENDER_DKIM_DOMAINS: "Supplier.example", BOOKS_SENDER_ROUTE_FIELDS: "buyer" });
    expect(c.sender).toMatchObject({ name: "Supplier", dkimDomains: ["supplier.example"], routeFields: ["buyer"] });
  });

  it("lets each job wait for its own settings", () => {
    expect(routerConfigured(loadConfig(TEST_ENV))).toBe(true);
    expect(syncConfigured(loadConfig(TEST_ENV))).toBe(true);
    expect(routerConfigured(loadConfig({ ...TEST_ENV, BOOKS_IMAP_PASSWORD: "" }))).toBe(false);
    expect(syncConfigured(loadConfig({ ...TEST_ENV, BOOKS_IMAP_PASSWORD: "" }))).toBe(true);
    expect(syncConfigured(loadConfig({ ...TEST_ENV, BOOKS_SECURO_ACCOUNT: "" }))).toBe(false);
    const noToken = loadConfig({ ...TEST_ENV, BOOKS_COMPANY_GLOBEX_TOKEN: "" });
    expect([routerConfigured(noToken), syncConfigured(noToken)]).toEqual([false, false]);
  });

  it("names what is wrong", () => {
    expect(() => loadConfig({ ...TEST_ENV, BOOKS_INVOICENINJA_URL: "invoices", BOOKS_SECURO_URL: "ftp://x" })).toThrow(
      /BOOKS_INVOICENINJA_URL.*BOOKS_SECURO_URL/,
    );
    expect(() => loadConfig({ ...TEST_ENV, BOOKS_COMPANY_ACME_INVOICE_PATTERN: "(" })).toThrow(/BOOKS_COMPANY_ACME_INVOICE_PATTERN/);
    expect(() => loadConfig({ ...TEST_ENV, BOOKS_SECURO_ACCOUNT: "main-account" })).toThrow(/BOOKS_SECURO_ACCOUNT/);
    expect(() => loadConfig({ ...TEST_ENV, BOOKS_START_DATE: "10.10.2026" })).toThrow(/BOOKS_START_DATE/);
    const without = { ...TEST_ENV } as Record<string, string | undefined>;
    for (const k of ["BOOKS_COMPANY_ACME_ID", "BOOKS_COMPANY_GLOBEX_TAG"]) delete without[k];
    expect(() => loadConfig(without)).toThrow(/BOOKS_COMPANY_ACME_ID must be set.*BOOKS_COMPANY_GLOBEX_TAG must be set/);
    for (const k of [
      "BOOKS_COMPANIES",
      "BOOKS_BANK_ACCOUNT",
      "BOOKS_START_DATE",
      "BOOKS_IMAP_HOST",
      "BOOKS_MAIL_ADDRESS",
      "BOOKS_SENDER_NAME",
      "BOOKS_SENDER_DKIM_DOMAINS",
      "BOOKS_SENDER_ROUTE_FIELDS",
      "BOOKS_SENDER_PAYEE",
    ])
      expect(() => loadConfig({ ...TEST_ENV, [k]: "" })).toThrow(new RegExp(k));
    expect(() => loadConfig({ ...TEST_ENV, BOOKS_COMPANIES: "acme, globex!" })).toThrow(/BOOKS_COMPANIES/);
    expect(() => loadConfig({ ...TEST_ENV, BOOKS_SENDER_ROUTE_FIELDS: "order,seller" })).toThrow(/BOOKS_SENDER_ROUTE_FIELDS/);
    expect(() => loadConfig({ ...TEST_ENV, BOOKS_SENDER_DKIM_DOMAINS: "amazon" })).toThrow(/BOOKS_SENDER_DKIM_DOMAINS/);
    expect(() => loadConfig({ ...TEST_ENV, BOOKS_LANGUAGE: "fr" })).toThrow(/BOOKS_LANGUAGE must be one of en, de/);
    expect(() => loadConfig({ ...TEST_ENV, BOOKS_SENDER_PAYEE: "(" })).toThrow(/BOOKS_SENDER_PAYEE must be a regular expression/);
    expect(() => loadConfig({ ...TEST_ENV, BOOKS_COMPANY_GLOBEX_PO: "ac" })).toThrow(/BOOKS_COMPANY_<KEY>_PO must differ/);
    expect(() => loadConfig({ ...TEST_ENV, BOOKS_COMPANY_GLOBEX_TAG: "biz-acme" })).toThrow(/BOOKS_COMPANY_<KEY>_TAG must differ/);
  });

  it("takes any number of companies", () => {
    const one = loadConfig({ ...TEST_ENV, BOOKS_COMPANIES: "ACME" });
    expect(Object.keys(one.companies)).toEqual(["acme"]);
    expect(syncConfigured(one)).toBe(true);
  });
});

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sources(p) : p.endsWith(".ts") && !p.endsWith(".test.ts") ? [p] : [];
  });
}

describe("the settings' lists", () => {
  it("envExampleListsEveryVariable", () => {
    const root = join(import.meta.dirname, "..");
    const known = Object.keys(VARIABLES).sort();
    const inEnv = [...new Set([...readFileSync(join(root, ".env.example"), "utf8").matchAll(/^#? ?([A-Z][A-Z0-9_<>]+)=/gm)].map((m) => m[1]!))].sort();
    expect(inEnv).toEqual(known);
    for (const f of sources(join(root, "src")))
      for (const m of readFileSync(f, "utf8").matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) expect(known).toContain(m[1]);
  });

  it("the settings page lists every variable", () => {
    const page = readFileSync(join(import.meta.dirname, "..", "docs", "reference", "settings.md"), "utf8");
    const onPage = [...new Set([...page.matchAll(/^\| `([A-Z][A-Z0-9_<>]+)`(?:, `([A-Z][A-Z0-9_<>]+)`)?/gm)].flatMap((m) => [m[1]!, ...(m[2] ? [m[2]] : [])]))];
    expect(onPage.sort()).toEqual(Object.keys(VARIABLES).sort());
  });
});
