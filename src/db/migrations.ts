// books-invoiceninja.sqlite's schema, in order, run at open (connection.ts) and recorded in PRAGMA user_version. A migration that has
// shipped is never edited: a change is a new migration at the end.
export type Migration = { name: string; sql: string };

export const MIGRATIONS: Migration[] = [
  {
    // service_state: small values the jobs keep (their last success, since when they fail). notices: what the owner was told, by a key
    // saying what it is about, so the same thing is pushed once and never again.
    name: "state and notices",
    sql: `
      create table service_state (key text primary key, value text not null);
      create table notices (
        key text primary key,
        job text not null,
        text text not null,
        at text not null
      );
    `,
  },
  {
    // The router's work. invoices: one row per e-invoice, by seller and number, and how far it got: uploading (stored before the upload,
    // so a crash in between is looked up, not uploaded blind), uploaded (Invoice Ninja took it, its queue makes the expense), booked (the
    // expense is found; its id is here). mails: what was decided about a mail, by its Message-ID, and whether it was moved.
    name: "invoices and mails",
    sql: `
      create table invoices (
        key text primary key,
        company text not null,
        number text not null,
        seller text not null,
        date text not null,
        amount real not null,
        currency text not null,
        message_id text not null,
        state text not null check (state in ('uploading', 'uploaded', 'booked')),
        expense_id text,
        uploaded_at text,
        updated_at text not null
      );
      create index invoices_state on invoices (state);
      create table mails (
        message_id text primary key,
        outcome text not null check (outcome in ('booked', 'unclear', 'rejected')),
        moved integer not null default 0,
        at text not null
      );
    `,
  },
  {
    // The bank sync's work: one row per Securo line that is business, by Securo's id. storing: stored before the call (a crash in between
    // is found again by the marker in the description), stored: its bank transaction's id is here, duplicate: the company had a bank
    // transaction of that date and amount already, so nothing was stored (ADR 0004). source says why it is business; a sender's charge
    // carries the invoice it equals. matched: whether the bank sync matched it (ADR 0005).
    name: "lines",
    sql: `
      create table lines (
        securo_id text primary key,
        company text not null,
        source text not null check (source in ('tag', 'sender')),
        invoice_key text,
        date text not null,
        amount real not null,
        base_type text not null check (base_type in ('DEBIT', 'CREDIT')),
        state text not null check (state in ('storing', 'stored', 'duplicate')),
        bank_transaction_id text,
        matched text check (matched in ('expense', 'invoice')),
        updated_at text not null
      );
      create unique index lines_invoice_key on lines (invoice_key) where invoice_key is not null;
    `,
  },
];
