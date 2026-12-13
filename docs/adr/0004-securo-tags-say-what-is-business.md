---
status: accepted
date: 2026-12-12
decision-makers: Marcel Bruckner
---

# Securo's tags say which line is business; the sender's charge only by its invoice

## Context and Problem Statement

The bank account is mixed: private lines next to each company's. Which line belongs to which company?

## Decision Outcome

Sorting is Securo's job. A line is business when it carries one company's tag, set by Securo's rules or by hand. Tags, not
categories, so a line keeps its category in Securo. A line with several companies' tags is booked nowhere and pushed.

The sender's charges often carry no tag, because the same card is used privately too. An untagged charge of the sender (its payee or
purpose matches the sender's pattern) is business only when it equals exactly one invoice the router booked: the same amount, 0 to 7
days after the invoice date, and no other charge equals that invoice too. It goes to that invoice's company; anything else stays
private.

Only posted lines count, never pending ones (their ids can change before the bank books them). The sync starts at the configured
start date: what came before was booked by hand. As a safety net a line is not stored when the company already has a bank
transaction with the same date, amount and direction made by someone else; the owner gets one push. A line that lost its tag or left
Securo after it was stored is never deleted; the owner gets one push.

### Consequences

- Good, because the rules live in one place, Securo, where the owner already sorts.
- Bad, because an untagged business line stays private until it is tagged.
