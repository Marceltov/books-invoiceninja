// The tables of books-invoiceninja.sqlite as kysely sees them (migrations.ts creates them).
import type { Generated } from "kysely";

export interface NoticesTable {
  /** What it is about, e.g. `mail:<message id>:unclear`; the same key is pushed once. */
  key: string;
  job: string;
  /** The text the owner got. */
  text: string;
  at: string;
}

export interface InvoicesTable {
  /** `<seller>|<number>`, lowercased: the same invoice sent again has the same key. */
  key: string;
  company: string;
  number: string;
  seller: string;
  /** The invoice's date, ISO. */
  date: string;
  amount: number;
  currency: string;
  message_id: string;
  state: "uploading" | "uploaded" | "booked";
  expense_id: string | null;
  uploaded_at: string | null;
  updated_at: string;
}

export interface MailsTable {
  message_id: string;
  outcome: "booked" | "unclear" | "rejected";
  /** 0 or 1. */
  moved: Generated<number>;
  at: string;
}

export interface LinesTable {
  /** Securo's id of the line. */
  securo_id: string;
  company: string;
  source: "tag" | "sender";
  /** For a sender's charge: the key of the invoice it equals. */
  invoice_key: string | null;
  date: string;
  amount: number;
  base_type: "DEBIT" | "CREDIT";
  state: "storing" | "stored" | "duplicate";
  bank_transaction_id: string | null;
  matched: "expense" | "invoice" | null;
  updated_at: string;
}

export interface DB {
  lines: LinesTable;
  invoices: InvoicesTable;
  mails: MailsTable;
  service_state: { key: string; value: string };
  notices: NoticesTable;
}
