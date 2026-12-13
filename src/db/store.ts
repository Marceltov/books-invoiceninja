// The Store: every query the service makes. Domain code gets it as rt.store and never sees kysely or better-sqlite3.
import type { Selectable } from "kysely";
import { databaseAnswers, openDatabase } from "./connection.ts";
import type { InvoicesTable, LinesTable, MailsTable, NoticesTable } from "./schema.ts";

export type NoticeRow = Selectable<NoticesTable>;
export type InvoiceRow = Selectable<InvoicesTable>;
export type MailRow = Selectable<MailsTable>;
export type LineRow = Selectable<LinesTable>;

export type Store = {
  getState(key: string): string | undefined;
  setState(key: string, value: string): void;
  deleteState(key: string): void;
  /** Records a notice; false when one with this key exists already (so it is not pushed again). */
  addNotice(row: NoticeRow): boolean;
  /** The newest notices, newest first. */
  recentNotices(limit: number): NoticeRow[];
  invoice(key: string): InvoiceRow | undefined;
  insertInvoice(row: Omit<InvoiceRow, "updated_at">, at: string): void;
  updateInvoice(key: string, patch: Partial<Pick<InvoiceRow, "state" | "expense_id" | "uploaded_at">>, at: string): void;
  /** Invoices uploaded or being uploaded whose expense isn't found yet, oldest first. */
  unfinishedInvoices(): InvoiceRow[];
  invoicesOfMail(messageId: string): InvoiceRow[];
  /** Booked invoices of the company dated on or after `from`. */
  bookedInvoices(from: string): InvoiceRow[];
  mail(messageId: string): MailRow | undefined;
  decideMail(messageId: string, outcome: MailRow["outcome"], at: string): void;
  markMoved(messageId: string): void;
  line(securoId: string): LineRow | undefined;
  insertLine(row: Omit<LineRow, "updated_at">, at: string): void;
  updateLine(securoId: string, patch: Partial<Pick<LineRow, "state" | "bank_transaction_id" | "matched">>, at: string): void;
  /** Lines stored in Invoice Ninja, oldest first. */
  storedLines(): LineRow[];
  /** The line an invoice was matched to as its sender's charge. */
  lineOfInvoice(invoiceKey: string): LineRow | undefined;
  transaction<T>(fn: () => T): T;
  answers(): boolean;
  close(): void;
};

export function openStore(dataDir: string): Store {
  const { exec, raw } = openDatabase(dataDir);
  const { q, all, first, run } = exec;
  return {
    getState: (key) => first(q.selectFrom("service_state").select("value").where("key", "=", key))?.value,
    setState: (key, value) =>
      void run(
        q
          .insertInto("service_state")
          .values({ key, value })
          .onConflict((oc) => oc.column("key").doUpdateSet({ value })),
      ),
    deleteState: (key) => void run(q.deleteFrom("service_state").where("key", "=", key)),
    addNotice: (row) =>
      run(
        q
          .insertInto("notices")
          .values(row)
          .onConflict((oc) => oc.column("key").doNothing()),
      ) > 0,
    recentNotices: (limit) => all(q.selectFrom("notices").selectAll().orderBy("at", "desc").limit(limit)),
    invoice: (key) => first(q.selectFrom("invoices").selectAll().where("key", "=", key)),
    insertInvoice: (row, at) => void run(q.insertInto("invoices").values({ ...row, updated_at: at })),
    updateInvoice: (key, patch, at) =>
      void run(
        q
          .updateTable("invoices")
          .set({ ...patch, updated_at: at })
          .where("key", "=", key),
      ),
    unfinishedInvoices: () => all(q.selectFrom("invoices").selectAll().where("state", "in", ["uploading", "uploaded"]).orderBy("updated_at").orderBy("key")),
    invoicesOfMail: (messageId) => all(q.selectFrom("invoices").selectAll().where("message_id", "=", messageId).orderBy("key")),
    bookedInvoices: (from) => all(q.selectFrom("invoices").selectAll().where("state", "=", "booked").where("date", ">=", from).orderBy("date").orderBy("key")),
    mail: (messageId) => first(q.selectFrom("mails").selectAll().where("message_id", "=", messageId)),
    decideMail: (messageId, outcome, at) =>
      void run(
        q
          .insertInto("mails")
          .values({ message_id: messageId, outcome, at })
          .onConflict((oc) => oc.column("message_id").doUpdateSet({ outcome, at })),
      ),
    markMoved: (messageId) => void run(q.updateTable("mails").set({ moved: 1 }).where("message_id", "=", messageId)),
    line: (securoId) => first(q.selectFrom("lines").selectAll().where("securo_id", "=", securoId)),
    insertLine: (row, at) => void run(q.insertInto("lines").values({ ...row, updated_at: at })),
    updateLine: (securoId, patch, at) =>
      void run(
        q
          .updateTable("lines")
          .set({ ...patch, updated_at: at })
          .where("securo_id", "=", securoId),
      ),
    storedLines: () => all(q.selectFrom("lines").selectAll().where("state", "=", "stored").orderBy("date").orderBy("securo_id")),
    lineOfInvoice: (invoiceKey) => first(q.selectFrom("lines").selectAll().where("invoice_key", "=", invoiceKey)),
    transaction: (fn) => raw.transaction(fn)(),
    answers: () => databaseAnswers(raw),
    close: () => raw.close(),
  };
}
