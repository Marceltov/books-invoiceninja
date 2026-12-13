// Securo, read only (ADR 0001): the posted lines of the bank account since the start date, with an access token of the workspace (scope
// transactions:read). Securo's read model carries no tags, so a tag's lines are asked for with its filter.
import type { Runtime } from "./runtime.ts";
import { call } from "./serviceerror.ts";

export type Line = {
  id: string;
  /** ISO date of the booking. */
  date: string;
  /** Always positive; `type` says the direction. */
  amount: number;
  type: "debit" | "credit";
  currency: string;
  payee: string;
  description: string;
  notes: string;
};

type Raw = {
  id: string;
  date: string;
  amount: number | string;
  type: string;
  currency?: string;
  status?: string;
  payee?: string | null;
  payee_name?: string | null;
  description?: string | null;
  notes?: string | null;
};

const PAGE = 500;

/** Every posted line of the account since the start date, oldest first; only the tag's when one is given. */
export async function postedLines(rt: Runtime, tag?: string): Promise<Line[]> {
  const { url, token, accountId } = rt.config.securo;
  const lines: Line[] = [];
  for (let page = 1; page <= 200; page++) {
    const q = new URLSearchParams({
      account_id: accountId ?? "",
      status: "posted",
      from: rt.config.startDate,
      workspace_only: "true",
      sort_by: "date",
      sort_dir: "asc",
      limit: String(PAGE),
      page: String(page),
    });
    if (tag) q.append("tags", tag);
    const r = await call(rt, "securo", `${url}/api/transactions?${q}`, {
      headers: { Authorization: `Bearer ${token ?? ""}`, accept: "application/json" },
      timeoutMs: 30_000,
    });
    let body: { items?: Raw[]; total?: number };
    try {
      body = (await r.json()) as typeof body;
    } catch {
      throw new Error("securo sent an answer that isn't JSON");
    }
    const items = body.items ?? [];
    for (const t of items) {
      if (t.status && t.status !== "posted") continue;
      const amount = Math.abs(Number(t.amount));
      if (!Number.isFinite(amount) || (t.type !== "debit" && t.type !== "credit")) throw new Error("securo sent a line without an amount or a direction");
      lines.push({
        id: t.id,
        date: t.date,
        amount,
        type: t.type,
        currency: t.currency ?? "EUR",
        payee: (t.payee ?? t.payee_name ?? "").trim(),
        description: (t.description ?? "").trim(),
        notes: (t.notes ?? "").trim(),
      });
    }
    if (items.length < PAGE || (body.total !== undefined && page * PAGE >= body.total)) return lines;
  }
  throw new Error("securo: more than 100000 lines since the start date");
}
