// The bank sync (ADR 0004): the bank account's business lines become bank transactions in their company's bank account. A line is
// business by its Securo tag, or as an untagged charge of the sender (BOOKS_SENDER_PAYEE) that equals exactly one booked e-invoice; every other line is private and
// never leaves home. Each line is stored before its bank transaction is made, which carries `[securo:<id>]` in its description, so a
// crash in between is found again instead of made twice.
import { companyOf, copyOf, type CompanyKey } from "./config.ts";
import type { InvoiceRow, LineRow } from "./db/store.ts";
import { bankAccountId, bankTransactionsOn, storeBankTransaction } from "./invoiceninja.ts";
import type { Run } from "./jobs.ts";
import { matchLines } from "./match.ts";
import type { Runtime } from "./runtime.ts";
import { postedLines, type Line } from "./securo.ts";

/** How many days after its invoice's date a sender's charge may be booked. */
const SENDER_DAYS = 7;
const DAY_MS = 24 * 60 * 60_000;

const sameAmount = (a: number, b: number) => Math.abs(a - b) < 0.005;
const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const what = (l: Line) => ({ date: l.date, amount: l.amount, payee: l.payee });
export const marker = (id: string) => `[securo:${id}]`;

/** The text of its bank transaction: payee, purpose and notes once each, and the marker. */
export function describe(l: Line): string {
  const parts = [...new Set([l.description, l.notes].filter(Boolean))].join(" · ");
  const text = `${l.payee}${parts ? `: ${parts}` : ""}`.slice(0, 400);
  return `${text} ${marker(l.id)}`;
}

type Decision = { company: CompanyKey; source: "tag" | "sender"; invoiceKey: string | null };

/** The invoices a sender's charge may be: booked, the same amount, at most a week before it, and not another line's. */
function senderCandidates(rt: Runtime, invoices: InvoiceRow[], l: Line): InvoiceRow[] {
  return invoices.filter((inv) => {
    const gap = day(l.date) - day(inv.date);
    const owner = rt.store.lineOfInvoice(inv.key);
    return sameAmount(inv.amount, l.amount) && gap >= 0 && gap <= SENDER_DAYS * DAY_MS && (!owner || owner.securo_id === l.id);
  });
}

/** One run: every posted line since the start date, decided and, when business and new, stored. */
export async function syncBank(rt: Runtime, run: Run): Promise<void> {
  const { companies } = rt.config;
  const keys = Object.keys(companies);
  const [all, ...ofEach] = await Promise.all([postedLines(rt), ...keys.map((k) => postedLines(rt, companies[k]!.tag))]);
  const tagged: Record<CompanyKey, Set<string>> = Object.fromEntries(keys.map((k, i) => [k, new Set(ofEach[i]!.map((l) => l.id))]));
  const tagsOf = (l: Line) => keys.filter((k) => tagged[k]!.has(l.id));
  const invoices = rt.store.bookedInvoices("0000-00-00");
  const payee = rt.config.sender.payee;
  const senderDebits = all.filter((l) => l.type === "debit" && payee.test(`${l.payee} ${l.description}`) && tagsOf(l).length === 0);
  const accounts = new Map<CompanyKey, string>();
  const account = async (c: CompanyKey) => accounts.get(c) ?? accounts.set(c, await bankAccountId(rt, c)).get(c)!;

  for (const l of all) {
    const known = rt.store.line(l.id);
    if (known && known.state !== "storing") continue;
    let decision: Decision | null = null;
    const tags = tagsOf(l);
    if (tags.length > 1) {
      run.tell(
        `line:${l.id}:both`,
        copyOf(rt.config).severalTags(
          what(l),
          tags.map((k) => companies[k]!.tag),
        ),
      );
      continue;
    }
    if (tags.length === 1) decision = { company: tags[0]!, source: "tag", invoiceKey: null };
    if (!decision && senderDebits.includes(l)) decision = senderDecision(rt, run, invoices, senderDebits, l);
    if (!decision) continue;
    if (l.currency !== "EUR") {
      run.tell(`line:${l.id}:currency`, copyOf(rt.config).notEuro(what(l), l.currency));
      continue;
    }
    await store(rt, run, l, decision, known, await account(decision.company));
  }
  checkStored(rt, run, all, tagged);
  await matchLines(rt, new Map(all.map((l) => [l.id, `${l.payee} ${l.description} ${l.notes}`])));
}

/** An untagged sender's charge's company: that of the one invoice it equals, when no other charge equals that invoice too. */
function senderDecision(rt: Runtime, run: Run, invoices: InvoiceRow[], debits: Line[], l: Line): Decision | null {
  const candidates = senderCandidates(rt, invoices, l);
  if (candidates.length === 0) return null;
  const inv = candidates[0]!;
  const rivals = debits.filter((d) => d.id !== l.id && !rt.store.line(d.id) && senderCandidates(rt, [inv], d).length > 0);
  if (candidates.length > 1 || rivals.length > 0) {
    run.tell(
      `line:${l.id}:ambiguous`,
      copyOf(rt.config).ambiguous(
        rt.config.sender.name,
        what(l),
        candidates.map((c) => c.number),
        rivals.length > 0,
      ),
    );
    return null;
  }
  return { company: inv.company, source: "sender", invoiceKey: inv.key };
}

async function store(rt: Runtime, run: Run, l: Line, d: Decision, known: LineRow | undefined, accountId: string): Promise<void> {
  const now = () => rt.clock().toISOString();
  const base_type = l.type === "credit" ? "CREDIT" : "DEBIT";
  const sameDay = await bankTransactionsOn(rt, d.company, l.date);
  const mine = sameDay.find((t) => t.description.includes(marker(l.id)));
  if (!known) {
    const row = {
      securo_id: l.id,
      company: d.company,
      source: d.source,
      invoice_key: d.invoiceKey,
      date: l.date,
      amount: l.amount,
      base_type,
      bank_transaction_id: null,
      matched: null,
    } as const;
    // Only one made by hand counts: two real lines of a day may have the same amount, and each of ours carries its marker.
    const twin = !mine && sameDay.some((t) => !t.description.includes("[securo:") && t.baseType === base_type && sameAmount(t.amount, l.amount));
    if (twin) {
      rt.store.insertLine({ ...row, state: "duplicate" }, now());
      run.tell(`line:${l.id}:duplicate`, copyOf(rt.config).duplicate(what(l), companyOf(rt.config, d.company).label));
      return;
    }
    rt.store.insertLine({ ...row, state: "storing" }, now());
  }
  const id =
    mine?.id ??
    (
      await storeBankTransaction(rt, d.company, {
        bank_integration_id: accountId,
        amount: l.amount,
        date: l.date,
        base_type,
        description: describe(l),
        participant_name: l.payee,
      })
    ).id;
  rt.store.updateLine(l.id, { state: "stored", bank_transaction_id: id }, now());
}

/** A stored line that lost its tag or is gone from Securo: nothing is deleted, the owner hears of it once. */
function checkStored(rt: Runtime, run: Run, all: Line[], tagged: Record<CompanyKey, Set<string>>): void {
  const present = new Map(all.map((l) => [l.id, l]));
  for (const row of rt.store.storedLines()) {
    const label = companyOf(rt.config, row.company).label;
    const l = present.get(row.securo_id);
    const where = { date: row.date, amount: row.amount, payee: l ? l.payee : null };
    if (!l) run.tell(`line:${row.securo_id}:gone`, copyOf(rt.config).gone(where, label));
    else if (row.source === "tag" && !tagged[row.company]?.has(row.securo_id))
      run.tell(`line:${row.securo_id}:untagged`, copyOf(rt.config).untagged(where, label, companyOf(rt.config, row.company).tag));
  }
}
