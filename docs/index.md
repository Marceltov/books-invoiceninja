---
hide: [toc]
---

# Your e-invoices and business bank lines, booked into Invoice Ninja

books-invoiceninja is a small service you run yourself. It reads the e-invoices a supplier mails you, such as Amazon Business's
ZUGFeRD invoices, and uploads each to the Invoice Ninja company its PO number names. It reads your bank account's lines from Securo
and books the business ones into that company's bank account, matched to their expense or invoice when that is certain. Private
lines never leave home, nothing is booked twice, and what it isn't sure of reaches you as one push instead of a guess.

[Set it up](start/setup.md){ .md-button .md-button--primary } [How it decides](guides/how-it-decides.md){ .md-button }

<div class="bi-cards" markdown>

[**The router**
Every 15 minutes: checks the sender's DKIM signature, reads the e-invoice and uploads it to the company of its PO number.](guides/how-it-decides.md#the-router)

[**The bank sync**
Every hour: a line is business by its Securo tag, or as the sender's charge equal to exactly one invoice. Everything else stays home.](guides/how-it-decides.md#the-bank-sync)

[**Matching**
A charge goes to its invoice's expense, a payment to the invoice it names, only when nothing else could fit.](guides/how-it-decides.md#matching)

[**What it stands for**
The lines it never crosses, and why you can trust it with your books.](values.md)

</div>

```mermaid
flowchart LR
  M["Mailbox<br/>(e-invoices)"] -->|"signed by the sender"| R["Router"]
  S["Securo<br/>(bank lines)"] -->|"tagged, or the sender's charge"| B["Bank sync"]
  R -->|"expense with the e-invoice"| I["Invoice Ninja<br/>(one company per PO number)"]
  B -->|"bank transaction, matched when certain"| I
  R -. "unsure" .-> P["One push to you"]
  B -. "unsure" .-> P
```

It is for people with the same setup: Invoice Ninja for the books, Securo for the bank, and
e-invoices by mail. It is not a framework for other banks or bookkeeping apps.
