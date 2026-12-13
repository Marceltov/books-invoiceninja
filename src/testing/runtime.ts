// A runtime for a test: a fresh books-invoiceninja.sqlite under the test's DATA_DIR, a fetch that fails unless the test replaces it, a
// clock the test sets, and a silent log.
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import pino from "pino";
import { loadConfig } from "../config.ts";
import { openRuntime, type Runtime } from "../runtime.ts";

export const TEST_ENV = {
  BOOKS_INVOICENINJA_URL: "https://invoices.test",
  BOOKS_COMPANIES: "acme,globex",
  BOOKS_COMPANY_ACME_NAME: "Acme",
  BOOKS_COMPANY_ACME_TOKEN: "in_acme",
  BOOKS_COMPANY_ACME_ID: "id-acme",
  BOOKS_COMPANY_ACME_PO: "AC",
  BOOKS_COMPANY_ACME_TAG: "biz-acme",
  BOOKS_COMPANY_ACME_INVOICE_PATTERN: "\\bAC-RE-\\d{4}-\\d{4,}\\b",
  BOOKS_COMPANY_GLOBEX_NAME: "Globex",
  BOOKS_COMPANY_GLOBEX_TOKEN: "in_globex",
  BOOKS_COMPANY_GLOBEX_ID: "id-globex",
  BOOKS_COMPANY_GLOBEX_PO: "GX",
  BOOKS_COMPANY_GLOBEX_TAG: "biz-globex",
  BOOKS_COMPANY_GLOBEX_INVOICE_PATTERN: "\\bGX-RE-\\d{4}-\\d{4,}\\b",
  BOOKS_BANK_ACCOUNT: "Main account",
  BOOKS_START_DATE: "2026-10-05",
  BOOKS_SECURO_URL: "http://securo.test:8000",
  BOOKS_SECURO_TOKEN: "sct_test",
  BOOKS_SECURO_ACCOUNT: "5b0c2f5e-8f3a-4f8e-9b1a-1d2c3e4f5a6b",
  BOOKS_IMAP_HOST: "imap.example.com",
  BOOKS_IMAP_USER: "mailbox@example.com",
  BOOKS_IMAP_PASSWORD: "imap_test",
  BOOKS_MAIL_ADDRESS: "invoices@example.com",
  BOOKS_SENDER_NAME: "Amazon",
  BOOKS_SENDER_DKIM_DOMAINS: "amazon.de,amazon.com",
  BOOKS_SENDER_ROUTE_FIELDS: "order,buyer",
  BOOKS_SENDER_PAYEE: "amazon|amzn",
  BOOKS_LANGUAGE: "de",
  BOOKS_NTFY_URL: "https://ntfy.test/topic",
};

export function testRuntime(env: Record<string, string> = {}): Runtime & { now: (iso: string) => void } {
  const dataDir = mkdtempSync(join(process.env.DATA_DIR!, "rt-"));
  const all: Record<string, string> = { ...TEST_ENV, DATA_DIR: dataDir, TZ: "Europe/Berlin", ...env };
  for (const [k, v] of Object.entries(all)) if (v === "") delete all[k];
  const rt = openRuntime(loadConfig(all));
  let now = new Date("2026-12-13T09:00:00Z");
  return {
    ...rt,
    log: pino({ level: "silent" }),
    clock: () => now,
    now: (iso) => (now = new Date(iso)),
    fetch: (async (url: string | URL | Request) => {
      throw new Error(`a test reached the network: ${String(url)}`);
    }) as typeof fetch,
  };
}
