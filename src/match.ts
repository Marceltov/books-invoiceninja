// Matching (ADR 0005): a bank transaction is matched only when it is certain, and everything else is left for the owner in Invoice Ninja.
// A sender's charge goes to the expense of the invoice it equals; a credit naming exactly one invoice number of its company goes to that
// invoice, when the invoice was sent (never a draft, which matching would mark sent) and its balance is the amount. Lines are tried for
// MATCH_DAYS after their date, then left alone.
import { companyOf } from "./config.ts";
import type { LineRow } from "./db/store.ts";
import { invoicesByNumber, matchBankTransaction } from "./invoiceninja.ts";
import type { Runtime } from "./runtime.ts";

const MATCH_DAYS = 60;
const DAY_MS = 24 * 60 * 60_000;
const SENT = "2";
const PARTIAL = "3";

/** Tries every stored, unmatched line that is young enough. `purposes` gives each line's text (payee, purpose, notes) by Securo id. */
export async function matchLines(rt: Runtime, purposes: Map<string, string>): Promise<void> {
  const oldest = rt.clock().getTime() - MATCH_DAYS * DAY_MS;
  for (const row of rt.store.storedLines()) {
    if (row.matched || !row.bank_transaction_id || Date.parse(`${row.date}T00:00:00Z`) < oldest) continue;
    if (row.source === "sender" && row.base_type === "DEBIT") await matchExpense(rt, row);
    else if (row.source === "tag" && row.base_type === "CREDIT") await matchInvoice(rt, row, purposes.get(row.securo_id) ?? "");
  }
}

async function matchExpense(rt: Runtime, row: LineRow): Promise<void> {
  const expense = row.invoice_key ? rt.store.invoice(row.invoice_key)?.expense_id : null;
  if (!expense) return;
  if (await matchBankTransaction(rt, row.company, row.bank_transaction_id!, { expense_id: expense }))
    rt.store.updateLine(row.securo_id, { matched: "expense" }, rt.clock().toISOString());
}

/** The distinct invoice numbers of the company in the text. */
export function invoiceNumbers(pattern: RegExp | null, text: string): string[] {
  if (!pattern) return [];
  return [...new Set(text.match(new RegExp(pattern.source, "g")) ?? [])];
}

async function matchInvoice(rt: Runtime, row: LineRow, purpose: string): Promise<void> {
  const numbers = invoiceNumbers(companyOf(rt.config, row.company).invoicePattern, purpose);
  if (numbers.length !== 1) return;
  const invoices = await invoicesByNumber(rt, row.company, numbers[0]!);
  if (invoices.length !== 1) return;
  const inv = invoices[0]!;
  if ((inv.statusId !== SENT && inv.statusId !== PARTIAL) || Math.abs(inv.balance - row.amount) >= 0.005) return;
  if (await matchBankTransaction(rt, row.company, row.bank_transaction_id!, { invoice_ids: inv.id }))
    rt.store.updateLine(row.securo_id, { matched: "invoice" }, rt.clock().toISOString());
}
