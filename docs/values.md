# What books-invoiceninja stands for

books-invoiceninja books other people's money: a business's invoices and its bank lines, next to the owner's private ones on the
same account. This page says what it will stay, whoever runs it and whatever it grows into.

It is for someone deciding whether to trust it with their books, and it is the yardstick for every change: a contribution, from a
person or an AI, is judged against these points, and a review names the one it touches.

## Lines never crossed

When a feature would be easier, or would sell better, by bending one of them, the feature changes or is not built.

### V1. No private line leaves home

A bank line reaches Invoice Ninja only when it is business for certain: it carries a company's Securo tag, or it is an untagged
charge of the configured sender that equals exactly one of the sender's invoices that was booked. Every other line stays in Securo,
whatever its amount, payee or purpose looks like.

**Rules out:** guessing business lines from payees, keywords or amounts alone; sending every line and sorting them out in Invoice
Ninja; a setting that books all lines of an account.

**ADRs:** 0004.

### V2. Nothing is booked twice

Every step is stored before the next, and the store is checked before each write. A crash, a restart or a mail sent again finds its
earlier work and continues it instead of making it again. A line Invoice Ninja already has (the same day and amount, made by hand)
is not added a second time.

**Rules out:** a write to Invoice Ninja that is not stored first; a retry that cannot tell whether the first attempt arrived.

**ADRs:** 0002, 0004.

### V3. Nothing is written when unsure

When the service cannot decide (an invoice without a known PO number, a charge that fits two invoices, a line that lost its tag),
it writes nothing and tells the owner once. Matching happens only when exactly one thing fits. Nothing is ever deleted.

**Rules out:** best-guess routing or matching; correcting or deleting what is already booked; asking again on every run.

**ADRs:** 0005.

## What you can rely on

### V4. It runs where you run it

One container with one SQLite file, on your own machine. Your tokens stay in your deployment; the service calls only Invoice Ninja,
Securo, your mailbox and your ntfy topic, and nothing else.

**Rules out:** a hosted service holding other people's books; telemetry; a call to anything the settings don't name.

### V5. It touches only what it is given

It reads and moves only mail sent to the configured address, and only into its own folders. It makes only the Invoice Ninja calls
its allowed list names, checks each token's company before the first call, and only reads Securo.

**Rules out:** reading or moving other mail; writing to Securo; an Invoice Ninja call outside the list.

**ADRs:** 0003.

### V6. It tells you once, and says how it is doing

What it could not decide reaches you as one push per run, each thing once. Each job logs one line per run (`router: ok`,
`bank-sync: FAILED <reason>`), so an alert can watch it; a token, a mail's text or a transaction's text never reaches the log.

**Rules out:** the same push every run; a log that needs reading to know whether it works; secrets or private text in the log.

## Principles that follow

### V7. The settings say how a business runs

Companies, their ids, PO numbers and tags, the sender, the mail address, the bank account and the start date come from the
settings, never from the code or the image. The same image serves every business.

**Rules out:** a default that is one business's value; a business's detail in the code, the image or the docs.

**ADRs:** 0006.

### V8. Small, for the same setup

It serves people who book with Invoice Ninja, bank through Securo and receive e-invoices by mail. Another bank or bookkeeping app is
a different tool, not an adapter here.

**Rules out:** adapters for other sources or targets; features the two jobs don't need.

**ADRs:** 0006.

## Changing this page

Points keep their numbers, so reviews and issues citing them stay right. A change needs the maintainer's approval and says why in
its pull request; weakening a line never crossed is a change to what the project is.
