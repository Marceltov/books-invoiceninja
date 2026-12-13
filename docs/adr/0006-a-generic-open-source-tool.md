---
status: accepted
date: 2026-12-13
decision-makers: Marcel Bruckner
---

# A generic open-source tool for people with the same setup

## Context and Problem Statement

The service was built for one business: its companies fixed in the code, with their ids, Securo tags, mail address, bank account and start date as defaults. Making its image public showed that it carried those details. Anyone who books into Invoice Ninja from Securo and receives e-invoices by mail could use the same service. Should it stay one business's service, or become a tool for others?

## Decision Drivers

- Nothing about the business that runs it in the code, the image or the docs (conventions: a service does not know where it runs).
- The guarantees stay: no private line leaves home, nothing is booked twice, nothing is written when unsure.
- Small: for people with the same setup (Invoice Ninja, Securo, e-invoices by mail), not a framework for other banks or bookkeeping apps.

## Considered Options

- Keep it private, for this business only.
- A generic tool for the same setup, open source.
- A framework with adapters for other banks and bookkeeping apps.

## Decision Outcome

A generic tool for the same setup, open source (2026-12-13). The framework was dropped: other sources and targets would add adapters nobody here uses.

- **Companies are a list in the settings**, each with its name, Invoice Ninja token and company id, PO code, Securo tag and invoice number pattern. No company, id, tag, address, bank account or date has a default; the deployment holds them.
- **The sender is a setting**: whose DKIM signature makes a mail trusted and which field (`BuyerOrderReferencedDocument` or `BuyerReference`) routes it. Amazon Business stays the documented first case.
- **Pushes in English and German**, from one text module per language, English first, chosen by a setting; a test checks the German one against the English one (conventions: language).
- **Lives at `Marceltov/books-invoiceninja`**, image `ghcr.io/marceltov/books-invoiceninja` (conventions: where a repository lives: a tool without its own brand). Moved before its first public release, so the image name never changes for a user.
- **Public from 0.1.0, from a clean start**: the public repository begins with one commit of the generic code. This repository's history (ADRs 0001–0005, tests with real values) stays private here; the decisions are carried over in general terms.
- **AGPL-3.0 with the contributor licence agreement**, as the other public services (mcp-login-proxy, trilium-recall, SesaMCP) (conventions: CLA).
- **What a public repository has**: a docs site with values and roadmap, releases from tags, and the security setup (conventions: docs site, values and roadmap, releases, security).
- **Not applied: MCP first.** The tool has no features a person or Claude uses, only two background jobs.

### Consequences

- Good, because the image and the code say nothing about the business, and others can run it.
- Good, because the deployment is the one place that says how this business runs it.
- Bad, because settings get longer and the per-company variables are renamed: the existing deployment changes with it.
- Bad, because a public repository needs care: reports, the agreement, releases.
