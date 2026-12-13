---
status: accepted
date: 2026-12-12
decision-makers: Marcel Bruckner
---

# The router reads only mail to one address, and books only what the sender signed

## Context and Problem Statement

The e-invoices often arrive in a mailbox that also holds the owner's own mail (an address of their own, delivered to their main
mailbox). Anyone can send a mail that looks like an invoice. What may the router read, and what does it trust?

## Considered Options

- A mailbox only for the e-invoices: the cleanest, but not every mail package has one to spare.
- Any mailbox, with the router reading only mail sent to the e-invoice address.

## Decision Outcome

Any mailbox, but only mail to the configured address (2026-12-12). The router never reads the body of, moves or marks any other
mail. Of that mail it books only mail with a passing DKIM signature of one of the sender's domains, checked by the service itself
against the key in DNS, not read from a header someone could write. Everything it touches goes to one of three folders the settings
name: booked, unclear, rejected.

### Consequences

- Good, because nothing new has to be set up at the mail provider.
- Bad, because the service may hold the login of the owner's main mailbox. Its tests show that it leaves every other mail alone.
