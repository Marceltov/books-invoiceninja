---
status: accepted
date: 2026-12-12
decision-makers: Marcel Bruckner
---

# E-invoices go in through Invoice Ninja's API upload, routed by the PO number

## Context and Problem Statement

A supplier (Amazon Business, the first case) sends every invoice as an e-invoice (ZUGFeRD, Factur-X) by mail to one address. Several
companies buy on one supplier account, and each company's orders carry its own PO number. How does each invoice become an expense
in the right company?

## Considered Options

- Invoice Ninja's expense mailbox: it needs Postmark, Mailgun or Brevo inbound when self-hosted, and one supplier address can't tell
  the companies apart.
- The service reads the mail, routes it by the PO number and uploads the file through `PUT /api/v1/edocument/upload` with that
  company's token.

## Decision Outcome

The upload (2026-12-12). The PO number is read from the CII XML (`BuyerOrderReferencedDocument/IssuerAssignedID`, or
`BuyerReference`, as the sender's settings say) and compared with each company's PO number. A missing or unknown PO number, and a
credit note (381), are not uploaded: the mail goes to the sender's "unclear" folder and the owner gets a push.

The upload is asynchronous: Invoice Ninja answers "Processing" and parses the file in a queue, so the service finds the expense
afterwards by its `transaction_reference` (the invoice number) and stores its id. Before uploading it looks for the same seller and
number in its database and for the number in the company's expenses, so a re-sent mail is skipped. Invoice Ninja itself also skips an
expense with the same amount, number and date.

### Consequences

- Good, because nothing has to be typed and the e-invoice is attached to the expense.
- Bad, because a sender that writes no PO number into the XML can't be routed; its mails land in the "unclear" folder.
- Bad, because the token must belong to an admin of the company (the upload checks it).
