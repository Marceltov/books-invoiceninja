---
status: accepted
date: 2026-12-12
decision-makers: Marcel Bruckner
---

# A bank transaction is matched only when it is certain

## Context and Problem Statement

A bank transaction in Invoice Ninja can be matched to an expense or to invoices; matching to invoices creates a payment. A wrong match is worse than none. When does the service match?

## Decision Outcome

Only in two cases:

- A debit that came in as the sender's charge (ADR 0004) is matched to its expense.
- A credit whose purpose names exactly one invoice number of that company (`BOOKS_COMPANY_<KEY>_INVOICE_PATTERN`) is matched to that invoice, when the invoice is sent or partly paid (never a draft) and its balance equals the amount.

Everything else stays unmatched for the owner in Invoice Ninja. Payouts of a payment provider too: when customer payments come in through an Invoice Ninja gateway already, the payout is a transfer. Credit notes are booked by hand until a real one shows how Invoice Ninja takes it. The service never creates, changes or sends invoices, quotes or payments other than by such a match.

### Consequences

- Good, because nothing is paid twice or matched to the wrong invoice.
- Bad, because transfers, partial payments and fees stay manual.
