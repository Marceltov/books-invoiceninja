// Invoice Ninja v5, one token per company. Every call goes to the company of its token, so before the first call of a process the token's
// company is checked against the id it must have (companies may share a name). Only the calls `allowed` lists are made.
import { companyOf, type CompanyKey } from "./config.ts";
import type { Runtime } from "./runtime.ts";
import { call } from "./serviceerror.ts";

const keys = (body: unknown) => (typeof body === "object" && body !== null && !(body instanceof FormData) ? Object.keys(body).sort().join() : null);

/** A match of exactly one bank transaction to an expense or to invoices, nothing else (ADR 0005). */
function oneMatch(body: unknown): boolean {
  const t = (body as { transactions?: unknown })?.transactions;
  if (keys(body) !== "transactions" || !Array.isArray(t) || t.length !== 1) return false;
  const k = keys(t[0]);
  return k === "expense_id,id" || k === "id,invoice_ids";
}

/** Everything the service may ask of Invoice Ninja. Nothing here emails, sends or changes an invoice, a quote or a payment. */
export function allowed(method: string, path: string, body: unknown): boolean {
  if (method === "GET")
    return (
      body === undefined &&
      (path === "/bank_integrations?per_page=100" ||
        /^\/expenses\?filter=[^&/#]+&per_page=\d+$/.test(path) ||
        /^\/invoices\?number=[^&/#]+$/.test(path) ||
        /^\/bank_transactions\?date_range=\d{4}-\d{2}-\d{2},\d{4}-\d{2}-\d{2}&status=active&per_page=\d+$/.test(path))
    );
  // Invoice Ninja answers the token's company to a POST without a body; it changes nothing.
  if (method === "POST" && path === "/companies/current") return body === undefined;
  if (method === "POST" && path === "/bank_transactions/match") return oneMatch(body);
  if (method === "POST" && path === "/bank_transactions") return keys(body) === "amount,bank_integration_id,base_type,date,description,participant_name";
  if (method === "POST" && path === "/edocument/upload")
    return body instanceof FormData && body.get("_method") === "PUT" && [...body.keys()].every((k) => k === "_method" || k === "documents[]");
  return false;
}

export type Expense = { id: string; amount: number; date: string; transactionReference: string; vendorId: string; deleted: boolean };

type RawExpense = { id: string; amount: number | string; date: string; transaction_reference?: string | null; vendor_id?: string; is_deleted?: boolean };

/** The company's live expenses whose transaction reference is exactly `reference` (an e-invoice's number, ADR 0002). */
export async function expensesByReference(rt: Runtime, company: CompanyKey, reference: string): Promise<Expense[]> {
  const r = await api<{ data?: RawExpense[] }>(rt, company, "GET", `/expenses?filter=${encodeURIComponent(reference)}&per_page=100`);
  return (r.data ?? [])
    .map((e) => ({
      id: e.id,
      amount: Number(e.amount),
      date: e.date,
      transactionReference: e.transaction_reference ?? "",
      vendorId: e.vendor_id ?? "",
      deleted: e.is_deleted === true,
    }))
    .filter((e) => !e.deleted && e.transactionReference === reference);
}

/**
 * Hands an e-invoice to Invoice Ninja, which parses it in its queue and makes an expense (vendor, amount, taxes, the file attached).
 * Laravel reads multipart only from a POST, so the PUT route is reached with `_method=PUT`. The answer carries no expense id.
 */
export async function uploadEDocument(rt: Runtime, company: CompanyKey, filename: string, file: Uint8Array, type: string): Promise<void> {
  const form = new FormData();
  form.set("_method", "PUT");
  form.append("documents[]", new Blob([new Uint8Array(file)], { type }), filename);
  await api(rt, company, "POST", "/edocument/upload", form);
}

/** Calls Invoice Ninja as one company; checks the token's company first, once per process. */
export async function api<T>(rt: Runtime, company: CompanyKey, method: string, path: string, body?: unknown): Promise<T> {
  if (!allowed(method, path, body)) throw new Error("not a call the service may make to Invoice Ninja");
  await checkCompany(rt, company);
  return raw<T>(rt, company, method, path, body);
}

async function raw<T>(rt: Runtime, company: CompanyKey, method: string, path: string, body?: unknown): Promise<T> {
  if (!allowed(method, path, body)) throw new Error("not a call the service may make to Invoice Ninja");
  const form = body instanceof FormData;
  const r = await call(rt, "invoiceninja", `${rt.config.invoiceNinjaUrl}/api/v1${path}`, {
    method,
    headers: {
      "X-API-TOKEN": companyOf(rt.config, company).token ?? "",
      "X-Requested-With": "XMLHttpRequest",
      accept: "application/json",
      ...(body === undefined || form ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    timeoutMs: 30_000,
  });
  try {
    return (await r.json()) as T;
  } catch {
    throw new Error("invoiceninja sent an answer that isn't JSON");
  }
}

const checked = new WeakMap<object, Set<CompanyKey>>();

/** Throws when the company's token belongs to another company than BOOKS_INVOICENINJA_COMPANY_<…> says. */
export async function checkCompany(rt: Runtime, company: CompanyKey): Promise<void> {
  const done = checked.get(rt.store) ?? new Set<CompanyKey>();
  checked.set(rt.store, done);
  if (done.has(company)) return;
  const current = await raw<{ data?: { id?: string } }>(rt, company, "POST", "/companies/current");
  const expected = companyOf(rt.config, company).companyId;
  if (current.data?.id !== expected) throw new Error(`the Invoice Ninja token for ${company} belongs to company ${current.data?.id ?? "?"}, not ${expected}`);
  done.add(company);
}

/** The id of the company's bank account of this name (BOOKS_BANK_ACCOUNT); exactly one must exist. */
export async function bankAccountId(rt: Runtime, company: CompanyKey): Promise<string> {
  const name = rt.config.bankAccount;
  const r = await api<{ data?: { id: string; bank_account_name?: string; is_deleted?: boolean }[] }>(rt, company, "GET", "/bank_integrations?per_page=100");
  const found = (r.data ?? []).filter((b) => !b.is_deleted && b.bank_account_name === name);
  if (found.length !== 1) throw new Error(`invoiceninja: ${found.length} bank accounts named "${name}" in ${company}, need exactly one`);
  return found[0]!.id;
}

export type BankTransaction = {
  id: string;
  amount: number;
  date: string;
  baseType: "DEBIT" | "CREDIT";
  description: string;
  /** 1 unmatched, 2 matched, 3 converted. */
  statusId: string;
  expenseId: string;
  invoiceIds: string;
};

type RawBankTransaction = {
  id: string;
  amount: number | string;
  date: string;
  base_type: string;
  description?: string;
  status_id?: string | number;
  expense_id?: string;
  invoice_ids?: string;
  is_deleted?: boolean;
};

const toBankTransaction = (t: RawBankTransaction): BankTransaction => ({
  id: t.id,
  amount: Number(t.amount),
  date: t.date,
  baseType: t.base_type?.toUpperCase() === "CREDIT" ? "CREDIT" : "DEBIT",
  description: t.description ?? "",
  statusId: String(t.status_id ?? ""),
  expenseId: t.expense_id ?? "",
  invoiceIds: t.invoice_ids ?? "",
});

/** The company's live bank transactions on one day. */
export async function bankTransactionsOn(rt: Runtime, company: CompanyKey, date: string): Promise<BankTransaction[]> {
  const r = await api<{ data?: RawBankTransaction[] }>(rt, company, "GET", `/bank_transactions?date_range=${date},${date}&status=active&per_page=100`);
  return (r.data ?? []).filter((t) => !t.is_deleted).map(toBankTransaction);
}

/** Creates an unmatched bank transaction in the company's bank account. */
export async function storeBankTransaction(
  rt: Runtime,
  company: CompanyKey,
  t: { bank_integration_id: string; amount: number; date: string; base_type: "DEBIT" | "CREDIT"; description: string; participant_name: string },
): Promise<BankTransaction> {
  const r = await api<{ data?: RawBankTransaction }>(rt, company, "POST", "/bank_transactions", t);
  if (!r.data?.id) throw new Error("invoiceninja stored a bank transaction without answering its id");
  return toBankTransaction(r.data);
}

export type Invoice = { id: string; number: string; statusId: string; balance: number; deleted: boolean };

/** The company's live invoices with exactly this number. */
export async function invoicesByNumber(rt: Runtime, company: CompanyKey, number: string): Promise<Invoice[]> {
  const r = await api<{ data?: { id: string; number: string; status_id: string | number; balance: number | string; is_deleted?: boolean }[] }>(
    rt,
    company,
    "GET",
    `/invoices?number=${encodeURIComponent(number)}`,
  );
  return (r.data ?? [])
    .map((i) => ({ id: i.id, number: i.number, statusId: String(i.status_id), balance: Number(i.balance), deleted: i.is_deleted === true }))
    .filter((i) => !i.deleted && i.number === number);
}

/**
 * Matches one bank transaction to an expense (Invoice Ninja links them) or to an invoice (Invoice Ninja records the payment). Returns
 * whether Invoice Ninja did it: it answers only the transactions it changed.
 */
export async function matchBankTransaction(
  rt: Runtime,
  company: CompanyKey,
  id: string,
  to: { expense_id: string } | { invoice_ids: string },
): Promise<boolean> {
  const r = await api<{ data?: { id: string }[] }>(rt, company, "POST", "/bank_transactions/match", { transactions: [{ id, ...to }] });
  return (r.data ?? []).some((t) => t.id === id);
}
