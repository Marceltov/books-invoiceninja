# How it decides

Two jobs, each on a timer, never twice at once. Each stores every step before the next, so a crash or restart continues where it
stopped ([V2](../values.md#v2-nothing-is-booked-twice)). When one is unsure, it writes nothing and tells you once
([V3](../values.md#v3-nothing-is-written-when-unsure)).

## The router

Every 15 minutes, for each mail to `BOOKS_MAIL_ADDRESS` since `BOOKS_START_DATE`:

```mermaid
flowchart TD
  A["Mail to the address"] --> B{"Passing DKIM signature of<br/>BOOKS_SENDER_DKIM_DOMAINS?"}
  B -- no --> X["Rejected folder, one push"]
  B -- yes --> C{"A readable e-invoice<br/>(ZUGFeRD, Factur-X, XRechnung)?"}
  C -- no --> U["Unclear folder, one push"]
  C -- yes --> D{"An invoice (380) whose PO number<br/>names a company?"}
  D -- no --> U
  D -- yes --> E["Uploaded to that company<br/>as an expense"]
  E --> F["Booked folder once the expense is there"]
```

- **The signature** is checked by the service itself against the key in DNS, never read from a header someone could have written.
- **The PO number** is read from the fields `BOOKS_SENDER_ROUTE_FIELDS` names, in that order, and compared with each company's
  `BOOKS_COMPANY_<KEY>_PO`, ignoring case. A credit note (381) or another document type is not uploaded.
- **An invoice already booked** (the same seller and number) is not uploaded again; one that arrives again with another company's
  PO number changes nothing and is told once.
- **Invoice Ninja makes the expense** from the e-invoice (vendor, VAT lines). An upload without its expense after a day is told once.

## The bank sync

Every hour, for the account's posted lines since `BOOKS_START_DATE`. A line is business only by one of two rules
([V1](../values.md#v1-no-private-line-leaves-home)):

1. **It carries exactly one company's tag** (`BOOKS_COMPANY_<KEY>_TAG`). A line with several is booked nowhere and told once.
2. **It is an untagged charge of the sender** (`BOOKS_SENDER_PAYEE` matches its payee or purpose) **that equals exactly one booked
   invoice**: the same amount, dated up to seven days after the invoice, and no other charge equals that invoice too. When two fit,
   it stays private and is told once; tag it to book it.

A business line becomes a bank transaction in its company's `BOOKS_BANK_ACCOUNT`, carrying `[securo:<id>]` in its description. One
that Invoice Ninja already has from someone else (the same day and amount, made by hand) is not added again; a line not in euros
is not booked. A booked line that loses its tag or disappears from Securo is told once; nothing is deleted.

## Matching

A stored bank transaction is matched only when exactly one thing fits, for up to 60 days after its date
([V3](../values.md#v3-nothing-is-written-when-unsure)):

- **A sender's charge** goes to the expense of the invoice it equals.
- **A tagged credit** goes to an invoice when its payee, purpose or notes name exactly one invoice number of the company
  (`BOOKS_COMPANY_<KEY>_INVOICE_PATTERN`), that invoice is sent or partly paid (never a draft), and its balance is the amount.

Everything else stays unmatched, for you in Invoice Ninja.
