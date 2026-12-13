---
status: accepted
date: 2026-12-12
decision-makers: Marcel Bruckner
---

# One self-hosted service books e-invoices and bank lines into Invoice Ninja

## Context and Problem Statement

A business books into Invoice Ninja, in one company or several. Its bank account is mixed: private lines next to each company's.
Exporting the account by hand, matching its lines and typing in supplier invoices takes hours and goes wrong. Private lines must
never leave home. Where does the automation run?

## Decision Drivers

- No private transaction in Invoice Ninja.
- Nothing booked twice, after a restart, a retry or a re-sent mail.
- No expense silently in the wrong company: when unsure it stays out and the owner is asked.

## Considered Options

- A plugin inside Securo, which syncs the bank already.
- A job on the server that runs the business's other software.
- One small service at home, next to Securo.

## Decision Outcome

One small service at home (2026-12-12). It reads Securo on the local network and the mailbox, and writes to Invoice Ninja; only
business lines leave home. Two jobs: the router (e-invoices, every 15 minutes) and the bank sync (bank lines, every hour). It only
reads Securo. Every step is stored before the next.

The plugin was dropped because it would couple bookkeeping to a personal-finance app's plugin sandbox (no API token for plugins,
reviewed installs); a job on the business's server because private bank data would have to go there.

Named `books-invoiceninja`: what comes in, and where it goes.

### Consequences

- Good, because private data stays at home and nothing has to be typed.
- Bad, because the home server's uptime affects the books: a day down is caught up later.
