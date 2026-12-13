// The service's settings, read once at start. Credentials may be missing: then the job that needs them waits, so the service can be
// deployed before they exist. A wrong or missing required value stops the start, naming every such variable. The company ids, the
// Securo tags and the mail address have no default: the image is public, and they are not (they come from the deployment's vault). VARIABLES names every variable read anywhere;
// .env.example lists exactly those (config.test.ts).
import * as z from "zod";
import { LANGUAGES, type Language } from "./copy/index.ts";

/** A company's key: what `BOOKS_COMPANIES` lists, in lower case; its settings are `BOOKS_COMPANY_<KEY>_…`. Stored with every row. */
export type CompanyKey = string;

export type CompanyConfig = {
  key: CompanyKey;
  /** BOOKS_COMPANY_<KEY>_NAME: what pushes call it. */
  label: string;
  /** BOOKS_COMPANY_<KEY>_TOKEN: a token of an admin of this company (the e-invoice upload checks it). */
  token: string | null;
  /** BOOKS_COMPANY_<KEY>_ID: the company id the token must belong to, checked before the first call. */
  companyId: string;
  /** BOOKS_COMPANY_<KEY>_PO: the PO number this company's orders carry, which routes their e-invoices to it. */
  po: string;
  /** BOOKS_COMPANY_<KEY>_TAG: the Securo tag of its lines. */
  tag: string;
  /** BOOKS_COMPANY_<KEY>_INVOICE_PATTERN: its invoice numbers as they appear in a transfer's purpose; null matches no credit. */
  invoicePattern: RegExp | null;
};

/** A field of the e-invoice that may carry a company's PO number: BuyerOrderReferencedDocument or BuyerReference. */
export type RouteField = "order" | "buyer";

export type Sender = {
  /** BOOKS_SENDER_NAME: what pushes call the sender, and the mailbox folder its mails are sorted into. */
  name: string;
  /** BOOKS_SENDER_DKIM_DOMAINS: a mail is the sender's when one of these (or a subdomain) signed it and the signature passes. */
  dkimDomains: string[];
  /** BOOKS_SENDER_ROUTE_FIELDS: the fields that route an e-invoice, in the order they are tried. */
  routeFields: RouteField[];
  /** BOOKS_SENDER_PAYEE: the sender's charges on the bank account, by payee or purpose. */
  payee: RegExp;
};

/** Where a decided mail goes. */
export type Folder = "booked" | "unclear" | "rejected";

export type Config = {
  /** BOOKS_INVOICENINJA_URL: Invoice Ninja, both companies. */
  invoiceNinjaUrl: string;
  /** BOOKS_COMPANIES, in its order. */
  companies: Record<CompanyKey, CompanyConfig>;
  /** BOOKS_BANK_ACCOUNT: the name of the bank account in each company the lines go to. */
  bankAccount: string;
  /** BOOKS_SECURO_URL, BOOKS_SECURO_TOKEN, BOOKS_SECURO_ACCOUNT: Securo, a read-only access token of the workspace, and the account. */
  securo: { url: string; token: string | null; accountId: string | null };
  /** BOOKS_START_DATE: lines and mails before it are not the service's. */
  startDate: string;
  /** BOOKS_IMAP_*: the mailbox the e-invoices arrive in, the address they are sent to, and the folders decided mail goes to ("/" between levels). */
  imap: { host: string; port: number; user: string | null; password: string | null; folder: string; address: string; folders: Record<Folder, string> };
  /** BOOKS_SENDER_*: who sends the e-invoices, and how they and the sender's charges are recognised. */
  sender: Sender;
  /** BOOKS_LANGUAGE: the language of the pushes. */
  language: Language;
  /** BOOKS_NTFY_URL: the topic the pushes go to. */
  ntfyUrl?: string;
  dataDir: string;
  port: number;
};

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const url = (name: string) => z.preprocess(blank, z.url({ protocol: /^https?$/, error: `${name} must be an http(s) URL` }));
const optional = z.preprocess(blank, z.string().trim().optional());
const required = (name: string) => z.preprocess(blank, z.string({ error: `${name} must be set` }).trim());

const schema = z.object({
  BOOKS_INVOICENINJA_URL: url("BOOKS_INVOICENINJA_URL"),
  BOOKS_COMPANIES: z.preprocess(
    blank,
    z
      .string({ error: "BOOKS_COMPANIES must be set" })
      .regex(/^\s*[a-z0-9]+(\s*,\s*[a-z0-9]+)*\s*$/i, { error: "BOOKS_COMPANIES must be keys of letters and digits, separated by commas" }),
  ),
  BOOKS_BANK_ACCOUNT: required("BOOKS_BANK_ACCOUNT"),
  BOOKS_SECURO_URL: url("BOOKS_SECURO_URL"),
  BOOKS_SECURO_TOKEN: optional,
  BOOKS_SECURO_ACCOUNT: z.preprocess(blank, z.uuid({ error: "BOOKS_SECURO_ACCOUNT must be the account's id (a UUID)" }).optional()),
  BOOKS_START_DATE: z.preprocess(blank, z.iso.date({ error: "BOOKS_START_DATE must be a date (YYYY-MM-DD)" })),
  BOOKS_IMAP_HOST: required("BOOKS_IMAP_HOST"),
  BOOKS_IMAP_PORT: z.preprocess(blank, z.coerce.number({ error: "BOOKS_IMAP_PORT must be a port number" }).int().min(1).max(65535).optional()),
  BOOKS_IMAP_USER: optional,
  BOOKS_IMAP_PASSWORD: optional,
  BOOKS_IMAP_FOLDER: optional,
  BOOKS_IMAP_BOOKED_FOLDER: optional,
  BOOKS_IMAP_UNCLEAR_FOLDER: optional,
  BOOKS_IMAP_REJECTED_FOLDER: optional,
  BOOKS_MAIL_ADDRESS: z.preprocess(blank, z.email({ error: "BOOKS_MAIL_ADDRESS must be a mail address" })),
  BOOKS_SENDER_NAME: required("BOOKS_SENDER_NAME"),
  BOOKS_SENDER_DKIM_DOMAINS: z.preprocess(
    blank,
    z
      .string({ error: "BOOKS_SENDER_DKIM_DOMAINS must be set" })
      .regex(/^\s*[a-z0-9.-]+\.[a-z]+(\s*,\s*[a-z0-9.-]+\.[a-z]+)*\s*$/i, { error: "BOOKS_SENDER_DKIM_DOMAINS must be domains, separated by commas" }),
  ),
  BOOKS_SENDER_ROUTE_FIELDS: z.preprocess(
    blank,
    z
      .string({ error: "BOOKS_SENDER_ROUTE_FIELDS must be set" })
      .regex(/^\s*(order|buyer)(\s*,\s*(order|buyer))?\s*$/i, { error: "BOOKS_SENDER_ROUTE_FIELDS must be order, buyer, or both separated by a comma" }),
  ),
  BOOKS_SENDER_PAYEE: required("BOOKS_SENDER_PAYEE"),
  BOOKS_LANGUAGE: z.preprocess(
    blank,
    z.enum(Object.keys(LANGUAGES) as [Language, ...Language[]], { error: `BOOKS_LANGUAGE must be one of ${Object.keys(LANGUAGES).join(", ")}` }).optional(),
  ),
  BOOKS_NTFY_URL: z.preprocess(blank, z.url({ protocol: /^https?$/, error: "BOOKS_NTFY_URL must be an http(s) URL" }).optional()),
  DATA_DIR: optional,
  PORT: z.preprocess(blank, z.coerce.number({ error: "PORT must be a port number" }).int().min(1).max(65535).optional()),
});

/** Each company's settings, `BOOKS_COMPANY_<KEY>_<setting>`. */
const COMPANY_SETTINGS = ["NAME", "TOKEN", "ID", "PO", "TAG", "INVOICE_PATTERN"] as const;

export const VARIABLES: Record<string, string> = {
  ...Object.fromEntries(Object.keys(schema.shape).map((k) => [k, "loadConfig"])),
  ...Object.fromEntries(COMPANY_SETTINGS.map((k) => [`BOOKS_COMPANY_<KEY>_${k}`, "loadConfig"])),
  BOOKS_LOG_LEVEL: "src/log.ts",
  TZ: "Node",
  NODE_EXTRA_CA_CERTS: "Node",
  PUID: "docker-entrypoint.mjs",
  PGID: "docker-entrypoint.mjs",
};

const trim = (u: string) => u.replace(/\/+$/, "");
const list = (v: string) => v.split(",").map((x) => x.trim().toLowerCase());

export function loadConfig(env: Record<string, string | undefined>): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => i.message).join("; "));
  const e = parsed.data;
  const problems: string[] = [];
  const keys = [...new Set(e.BOOKS_COMPANIES.split(",").map((k) => k.trim().toLowerCase()))];
  const companies: Record<CompanyKey, CompanyConfig> = {};
  for (const key of keys) {
    const name = (setting: (typeof COMPANY_SETTINGS)[number]) => `BOOKS_COMPANY_${key.toUpperCase()}_${setting}`;
    const get = (setting: (typeof COMPANY_SETTINGS)[number]) => env[name(setting)]?.trim() || undefined;
    const need = (setting: (typeof COMPANY_SETTINGS)[number]) => get(setting) ?? (problems.push(`${name(setting)} must be set`), "");
    let invoicePattern: RegExp | null = null;
    const source = get("INVOICE_PATTERN");
    if (source !== undefined) {
      try {
        invoicePattern = new RegExp(source, "g");
      } catch {
        problems.push(`${name("INVOICE_PATTERN")} must be a regular expression`);
      }
    }
    companies[key] = { key, label: need("NAME"), token: get("TOKEN") ?? null, companyId: need("ID"), po: need("PO"), tag: need("TAG"), invoicePattern };
  }
  const all = Object.values(companies);
  for (const [what, of] of [
    ["PO", (c: CompanyConfig) => c.po.toUpperCase()],
    ["TAG", (c: CompanyConfig) => c.tag],
  ] as const)
    if (new Set(all.map(of)).size < all.length) problems.push(`BOOKS_COMPANY_<KEY>_${what} must differ between the companies`);
  let payee = /$^/;
  try {
    payee = new RegExp(e.BOOKS_SENDER_PAYEE, "i");
  } catch {
    problems.push("BOOKS_SENDER_PAYEE must be a regular expression");
  }
  if (problems.length > 0) throw new Error(problems.join("; "));
  const config: Config = {
    invoiceNinjaUrl: trim(e.BOOKS_INVOICENINJA_URL),
    companies,
    bankAccount: e.BOOKS_BANK_ACCOUNT,
    securo: { url: trim(e.BOOKS_SECURO_URL), token: e.BOOKS_SECURO_TOKEN ?? null, accountId: e.BOOKS_SECURO_ACCOUNT ?? null },
    startDate: e.BOOKS_START_DATE,
    imap: {
      host: e.BOOKS_IMAP_HOST,
      port: e.BOOKS_IMAP_PORT ?? 993,
      user: e.BOOKS_IMAP_USER ?? null,
      password: e.BOOKS_IMAP_PASSWORD ?? null,
      folder: e.BOOKS_IMAP_FOLDER ?? "INBOX",
      address: e.BOOKS_MAIL_ADDRESS.toLowerCase(),
      folders: {
        booked: e.BOOKS_IMAP_BOOKED_FOLDER ?? `${e.BOOKS_SENDER_NAME}/Booked`,
        unclear: e.BOOKS_IMAP_UNCLEAR_FOLDER ?? `${e.BOOKS_SENDER_NAME}/Unclear`,
        rejected: e.BOOKS_IMAP_REJECTED_FOLDER ?? `${e.BOOKS_SENDER_NAME}/Rejected`,
      },
    },
    sender: {
      name: e.BOOKS_SENDER_NAME,
      dkimDomains: list(e.BOOKS_SENDER_DKIM_DOMAINS),
      routeFields: [...new Set(list(e.BOOKS_SENDER_ROUTE_FIELDS))] as RouteField[],
      payee,
    },
    language: e.BOOKS_LANGUAGE ?? "en",
    dataDir: e.DATA_DIR ?? "/data",
    port: e.PORT ?? 8080,
  };
  if (e.BOOKS_NTFY_URL) config.ntfyUrl = e.BOOKS_NTFY_URL;
  return config;
}

/** Whether Invoice Ninja's token is there for every company; every job needs them. */
export const booksConfigured = (c: Config): boolean => Object.values(c.companies).every((co) => Boolean(co.token));
/** Whether the router has what it needs: the mailbox's login and every token. */
export const routerConfigured = (c: Config): boolean => booksConfigured(c) && Boolean(c.imap.user && c.imap.password);
/** Whether the bank sync has what it needs: Securo's token and account, and every token. */
export const syncConfigured = (c: Config): boolean => booksConfigured(c) && Boolean(c.securo.token && c.securo.accountId);

/** A company's settings; one no longer in BOOKS_COMPANIES that the db still names stops the job, loudly. */
export function companyOf(c: Config, key: CompanyKey): CompanyConfig {
  const found = c.companies[key];
  if (!found) throw new Error(`company ${key} is in the database but not in BOOKS_COMPANIES`);
  return found;
}

/** The texts of the configured language. */
export const copyOf = (c: Config) => LANGUAGES[c.language];
