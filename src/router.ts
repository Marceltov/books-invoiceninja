// The router (ADR 0002, 0003): every e-invoice the sender (BOOKS_SENDER_*) mailed becomes an expense in the company its PO number names.
// A mail is decided once (booked, unclear, rejected) and then moved; an invoice is stored before it is uploaded, so a crash or a re-sent
// mail never books it twice. Whatever the router can't decide stays out of Invoice Ninja and reaches the owner as a notice.
import { createHash } from "node:crypto";
import { simpleParser, type Attachment } from "mailparser";
import { companyOf, copyOf, type CompanyKey } from "./config.ts";
import type { InvoiceRow } from "./db/store.ts";
import { senderSigner, type Resolver } from "./dkim.ts";
import { expensesByReference, uploadEDocument } from "./invoiceninja.ts";
import type { Run } from "./jobs.ts";
import type { Folder, Mail, Mailbox } from "./mailbox.ts";
import type { Runtime } from "./runtime.ts";
import { extractXml, parseInvoice, type EInvoice } from "./zugferd.ts";

export type RouterDeps = { openMailbox: (rt: Runtime) => Promise<Mailbox>; resolver?: Resolver };

/** How long an uploaded invoice may stay without its expense before the owner hears of it. */
const EXPENSE_WAIT_MS = 24 * 60 * 60_000;

const sameAmount = (a: number, b: number) => Math.abs(a - b) < 0.005;
const keyOf = (inv: EInvoice) => `${inv.seller}|${inv.number}`.toLowerCase();

/** One run: first the uploads still waiting for their expense, then every mail to the address. */
export async function route(rt: Runtime, run: Run, deps: RouterDeps): Promise<void> {
  await settleUploads(rt, run);
  const box = await deps.openMailbox(rt);
  try {
    for (const mail of await box.mails()) await handleMail(rt, run, box, mail, deps.resolver);
  } finally {
    await box.close();
  }
}

/** Finds the expense of each uploaded invoice; one waiting for a day is told once. */
async function settleUploads(rt: Runtime, run: Run): Promise<void> {
  for (const row of rt.store.unfinishedInvoices()) {
    const found = (await expensesByReference(rt, row.company, row.number)).filter((e) => sameAmount(e.amount, row.amount));
    if (found.length > 0) {
      rt.store.updateInvoice(row.key, { state: "booked", expense_id: found[0]!.id }, rt.clock().toISOString());
      continue;
    }
    const since = row.uploaded_at ? Date.parse(row.uploaded_at) : null;
    if (row.state === "uploaded" && since !== null && rt.clock().getTime() - since >= EXPENSE_WAIT_MS)
      run.tell(
        `invoice:${row.key}:no-expense`,
        copyOf(rt.config).noExpense({ number: row.number, seller: row.seller, amount: row.amount }, label(rt, row.company)),
      );
  }
}

const label = (rt: Runtime, c: CompanyKey) => companyOf(rt.config, c).label;

/** The invoice's values in BOOKS_SENDER_ROUTE_FIELDS, in their order, the empty ones left out. */
const routeReferences = (rt: Runtime, inv: EInvoice): string[] =>
  rt.config.sender.routeFields.map((f) => (f === "order" ? inv.orderReference : inv.buyerReference)?.trim() ?? "").filter(Boolean);

/** The company whose PO number the invoice carries, in the first of BOOKS_SENDER_ROUTE_FIELDS that has one; null for none. */
export function routedCompany(rt: Runtime, inv: EInvoice): CompanyKey | null {
  for (const ref of routeReferences(rt, inv)) {
    const po = ref.toUpperCase();
    for (const c of Object.values(rt.config.companies)) if (c.po.toUpperCase() === po) return c.key;
  }
  return null;
}

type Found = { inv: EInvoice; file: Uint8Array; filename: string; type: string };

/** The e-invoices of a mail: each PDF's embedded XML, and XML attached as it is. */
async function invoicesOf(attachments: Attachment[]): Promise<Found[]> {
  const found: Found[] = [];
  for (const a of attachments) {
    const name = a.filename ?? "";
    const pdf = a.contentType === "application/pdf" || /\.pdf$/i.test(name);
    const xmlFile = /^(application|text)\/xml$/.test(a.contentType) || /\.xml$/i.test(name);
    const xml = pdf ? await extractXml(new Uint8Array(a.content)) : xmlFile ? a.content.toString("utf8") : null;
    const inv = xml ? parseInvoice(xml) : null;
    if (inv)
      found.push({
        inv,
        file: new Uint8Array(a.content),
        filename: `${inv.number.replace(/[^A-Za-z0-9._-]/g, "_")}.${pdf ? "pdf" : "xml"}`,
        type: pdf ? "application/pdf" : "application/xml",
      });
  }
  return found;
}

async function handleMail(rt: Runtime, run: Run, box: Mailbox, mail: Mail, resolver?: Resolver): Promise<void> {
  const parsed = await simpleParser(mail.source, { skipHtmlToText: true, skipTextToHtml: true, skipImageLinks: true });
  const id = parsed.messageId ?? `sha256:${createHash("sha256").update(mail.source).digest("hex")}`;
  const subject = parsed.subject ?? "(ohne Betreff)";
  const now = () => rt.clock().toISOString();

  const decided = rt.store.mail(id);
  if (decided) return moveDecided(rt, box, mail, id, decided.outcome);

  const sender = rt.config.sender.name;
  const copy = copyOf(rt.config);
  const folder = (f: Folder) => rt.config.imap.folders[f];
  if (!(await senderSigner(mail.source, rt.config.sender.dkimDomains, resolver))) {
    rt.store.decideMail(id, "rejected", now());
    run.tell(`mail:${id}:rejected`, copy.rejected(rt.config.imap.address, sender, subject, folder("rejected")));
    return moveDecided(rt, box, mail, id, "rejected");
  }

  const found = await invoicesOf(parsed.attachments);
  const problems: string[] = [];
  if (found.length === 0) problems.push(copy.noEInvoice(sender, subject));
  for (const { inv } of found) {
    const what = { number: inv.number, seller: inv.seller, amount: inv.total };
    if (inv.typeCode === "381") problems.push(copy.creditNote(what));
    else if (inv.typeCode !== "380") problems.push(copy.otherType(inv.typeCode, what));
    else if (!routedCompany(rt, inv)) problems.push(copy.unknownPo(what, routeReferences(rt, inv)[0] ?? null));
  }
  if (problems.length > 0) {
    rt.store.decideMail(id, "unclear", now());
    run.tell(`mail:${id}:unclear`, copy.unclear(problems, folder("unclear")));
    return moveDecided(rt, box, mail, id, "unclear");
  }

  const rows: InvoiceRow[] = [];
  for (const f of found) rows.push(await book(rt, run, routedCompany(rt, f.inv)!, f, id));
  if (rows.every((r) => r.state === "booked")) {
    rt.store.decideMail(id, "booked", now());
    await moveDecided(rt, box, mail, id, "booked");
  }
}

/** Books one invoice unless it is booked already; returns its row as it is now. */
async function book(rt: Runtime, run: Run, company: CompanyKey, f: Found, messageId: string): Promise<InvoiceRow> {
  const { inv } = f;
  const key = keyOf(inv);
  const now = () => rt.clock().toISOString();
  const row = rt.store.invoice(key);
  if (row && row.company !== company) {
    run.tell(`invoice:${key}:company`, copyOf(rt.config).otherCompany(inv.number, inv.seller, label(rt, company), label(rt, row.company)));
    return row;
  }
  if (row && row.state !== "uploading") return row;
  if (!row) {
    const existing = (await expensesByReference(rt, company, inv.number)).filter((e) => sameAmount(e.amount, inv.total));
    const base = { key, company, number: inv.number, seller: inv.seller, date: inv.date, amount: inv.total, currency: inv.currency, message_id: messageId };
    if (existing.length > 0) {
      rt.store.insertInvoice({ ...base, state: "booked", expense_id: existing[0]!.id, uploaded_at: null }, now());
      return rt.store.invoice(key)!;
    }
    rt.store.insertInvoice({ ...base, state: "uploading", expense_id: null, uploaded_at: null }, now());
  }
  await uploadEDocument(rt, company, f.filename, f.file, f.type);
  rt.store.updateInvoice(key, { state: "uploaded", uploaded_at: now() }, now());
  rt.log.info({ company }, "router: an e-invoice was uploaded");
  return rt.store.invoice(key)!;
}

async function moveDecided(rt: Runtime, box: Mailbox, mail: Mail, id: string, outcome: "booked" | "unclear" | "rejected"): Promise<void> {
  await box.move(mail.uid, outcome);
  rt.store.markMoved(id);
}
