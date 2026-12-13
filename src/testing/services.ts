// Fakes of the services for tests: Invoice Ninja (both companies, its expenses and its e-invoice queue), the mailbox, and mails as
// a sender (Amazon Business, the documented first case) sends them. No test reaches the network.
import type { CompanyKey } from "../config.ts";
import type { Folder, Mail, Mailbox } from "../mailbox.ts";
import { parseInvoice } from "../zugferd.ts";
import { extractXml } from "../zugferd.ts";
import { signed } from "./dkim.ts";
import { fakeFetch, type Call } from "./fetch.ts";

export type FakeBankTransaction = {
  id: string;
  bank_integration_id?: string;
  amount: number;
  date: string;
  base_type: "DEBIT" | "CREDIT";
  description: string;
  participant_name?: string;
  status_id: string;
  expense_id: string;
  invoice_ids: string;
  is_deleted?: boolean;
};

export type FakeInvoice = { id: string; number: string; status_id: string; balance: number; is_deleted?: boolean };

export type FakeExpense = { id: string; amount: number; date: string; transaction_reference: string; vendor_id: string; is_deleted?: boolean };

/** The test env's companies (TEST_ENV). */
export type TestCompany = "acme" | "globex";

/** Invoice Ninja with the test env's two companies, told apart by the token. Uploads wait in `queue` until `process()` turns them into expenses. */
export function fakeInvoiceNinja() {
  const companyOf = (c: Call): TestCompany => (c.headers["x-api-token"] === "in_acme" ? "acme" : "globex");
  const state = {
    expenses: { acme: [] as FakeExpense[], globex: [] as FakeExpense[] },
    queue: [] as { company: TestCompany; file: Uint8Array; name: string }[],
    uploads: [] as { company: TestCompany; name: string }[],
    failUpload: false,
    failStore: false,
    next: 1,
    banks: { acme: [{ id: "bankacme", bank_account_name: "Main account" }], globex: [{ id: "bankglobex", bank_account_name: "Main account" }] } as Record<
      TestCompany,
      { id: string; bank_account_name: string; is_deleted?: boolean }[]
    >,
    transactions: { acme: [] as FakeBankTransaction[], globex: [] as FakeBankTransaction[] },
    matches: [] as { company: CompanyKey; body: unknown }[],
    invoices: { acme: [] as FakeInvoice[], globex: [] as FakeInvoice[] },
    payments: [] as { company: CompanyKey; invoice: string; amount: number }[],
  };
  const { fetch, calls } = fakeFetch(async (c) => {
    const company = companyOf(c);
    const path = c.url.replace("https://invoices.test/api/v1", "");
    if (path === "/companies/current" && c.method === "POST") return Response.json({ data: { id: company === "acme" ? "id-acme" : "id-globex" } });
    if (path.startsWith("/expenses?filter=")) {
      const filter = decodeURIComponent(path.slice("/expenses?filter=".length).split("&")[0]!);
      return Response.json({ data: state.expenses[company].filter((e) => e.transaction_reference.includes(filter)) });
    }
    if (path === "/edocument/upload" && c.method === "POST" && c.body instanceof FormData) {
      if (state.failUpload) return new Response("{}", { status: 500 });
      const file = c.body.get("documents[]") as File;
      state.queue.push({ company, file: new Uint8Array(await file.arrayBuffer()), name: file.name });
      state.uploads.push({ company, name: file.name });
      return Response.json({ message: "Processing...." });
    }
    if (path === "/bank_integrations?per_page=100") return Response.json({ data: state.banks[company] });
    if (path.startsWith("/bank_transactions?date_range=")) {
      const [from] = new URL(c.url).searchParams.get("date_range")!.split(",");
      return Response.json({ data: state.transactions[company].filter((t) => t.date === from && !t.is_deleted) });
    }
    if (path.startsWith("/invoices?number=")) {
      const n = decodeURIComponent(path.slice("/invoices?number=".length));
      return Response.json({ data: state.invoices[company].filter((i) => i.number === n) });
    }
    if (path === "/bank_transactions/match" && c.method === "POST") {
      const body = JSON.parse(String(c.body)) as { transactions: { id: string; expense_id?: string; invoice_ids?: string }[] };
      state.matches.push({ company, body });
      const changed: FakeBankTransaction[] = [];
      for (const m of body.transactions) {
        const t = state.transactions[company].find((x) => x.id === m.id);
        if (!t || t.status_id === "3") continue;
        if (m.expense_id && state.expenses[company].some((e) => e.id === m.expense_id)) {
          Object.assign(t, { status_id: "3", expense_id: m.expense_id });
          changed.push(t);
        }
        const inv = state.invoices[company].find((i) => i.id === m.invoice_ids);
        if (inv) {
          state.payments.push({ company, invoice: inv.id, amount: t.amount });
          Object.assign(inv, { balance: inv.balance - t.amount, status_id: "4" });
          Object.assign(t, { status_id: "3", invoice_ids: inv.id });
          changed.push(t);
        }
      }
      return Response.json({ data: changed });
    }
    if (path === "/bank_transactions" && c.method === "POST") {
      if (state.failStore) return new Response("{}", { status: 500 });
      const b = JSON.parse(String(c.body)) as FakeBankTransaction;
      const t = { ...b, id: `bt${state.next++}`, status_id: "1", expense_id: "", invoice_ids: "" };
      state.transactions[company].push(t);
      return Response.json({ data: t });
    }
    if (c.url.startsWith("https://ntfy.test/")) return new Response("ok");
    throw new Error(`unexpected ${c.method} ${c.url}`);
  });
  /** Invoice Ninja's queue: each upload becomes an expense, unless one with its amount, number and date exists. */
  async function process(): Promise<void> {
    for (const u of state.queue.splice(0)) {
      const xml = u.name.endsWith(".pdf") ? await extractXml(u.file) : new TextDecoder().decode(u.file);
      const inv = xml ? parseInvoice(xml) : null;
      if (!inv) continue;
      const list = state.expenses[u.company];
      if (list.some((e) => e.transaction_reference === inv.number && e.amount === inv.total && e.date === inv.date)) continue;
      list.push({ id: `exp${state.next++}`, amount: inv.total, date: inv.date, transaction_reference: inv.number, vendor_id: "amazon" });
    }
  }
  return { fetch, calls, state, process, pushes: () => calls.filter((c) => c.url.startsWith("https://ntfy.test/")) };
}

/** A mailbox holding `mails`; moving takes a mail out and records where it went. */
export function fakeMailbox(mails: Mail[]) {
  const moved: { uid: number; to: Folder }[] = [];
  let failMove = false;
  const box: Mailbox = {
    mails: async () => [...mails],
    move: async (uid, to) => {
      if (failMove) throw new Error("mailbox: moving a mail failed");
      moved.push({ uid, to });
      mails.splice(
        mails.findIndex((m) => m.uid === uid),
        1,
      );
    },
    close: async () => {},
  };
  return { box, moved, mails, failMoves: (v: boolean) => (failMove = v) };
}

/** A mail to the address with the files attached, from `from`, signed by `signer` (or unsigned when null); Amazon Business by default. */
export async function invoiceMail(
  uid: number,
  files: { name: string; type: string; content: Uint8Array | string }[],
  opts: { from?: string; signer?: string | null; messageId?: string; subject?: string } = {},
): Promise<Mail> {
  const boundary = "b0undary";
  const parts = files.map((f) =>
    [
      `--${boundary}`,
      `Content-Type: ${f.type}; name="${f.name}"`,
      `Content-Disposition: attachment; filename="${f.name}"`,
      "Content-Transfer-Encoding: base64",
      "",
      Buffer.from(f.content).toString("base64").replace(/.{76}/g, "$&\r\n"),
    ].join("\r\n"),
  );
  const mail = [
    `From: ${opts.from ?? "Amazon Business <no-reply@amazon.de>"}`,
    "To: invoices@example.com",
    `Subject: ${opts.subject ?? "Ihre Rechnung"}`,
    "Date: Mon, 14 Dec 2026 10:00:00 +0100",
    `Message-ID: <${opts.messageId ?? `m${uid}@amazon.de`}>`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    "Anbei Ihre Rechnung.",
    ...parts,
    `--${boundary}--`,
    "",
  ].join("\r\n");
  const signer = opts.signer === undefined ? "amazon.de" : opts.signer;
  return { uid, source: signer === null ? Buffer.from(mail) : await signed(mail, signer) };
}

export type FakeLine = {
  id: string;
  date: string;
  amount: number;
  type: "debit" | "credit";
  payee: string;
  description?: string;
  notes?: string;
  currency?: string;
  tags?: string[];
  status?: string;
};

/** Securo with the account's lines; the tags filter works like Securo's (any of the given tags). */
export function fakeSecuro(lines: FakeLine[]) {
  const { fetch, calls } = fakeFetch((c) => {
    const u = new URL(c.url);
    if (u.pathname !== "/api/transactions") throw new Error(`unexpected ${c.url}`);
    const tags = u.searchParams.getAll("tags");
    const from = u.searchParams.get("from") ?? "";
    const items = lines
      .filter((l) => l.date >= from && (l.status ?? "posted") === u.searchParams.get("status"))
      .filter((l) => tags.length === 0 || tags.some((t) => l.tags?.includes(t)))
      .map((l) => ({ status: "posted", currency: "EUR", notes: null, description: "", ...l, tags: undefined }));
    return Response.json({ items, total: items.length, page: 1, limit: 500 });
  });
  return { fetch, calls, lines };
}

/** One fetch for several fakes, by the URL's start. */
export function route(...fakes: [string, typeof fetch][]): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const f = fakes.find(([prefix]) => url.startsWith(prefix));
    if (!f) throw new Error(`a test reached the network: ${url}`);
    return f[1](input, init);
  }) as typeof fetch;
}
