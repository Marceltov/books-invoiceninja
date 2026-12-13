# CLAUDE.md

books-invoiceninja: bookkeeping into the Invoice Ninja companies `BOOKS_COMPANIES` lists. The router (`src/router.ts`) books the e-invoices a sender (`BOOKS_SENDER_*`,
Amazon Business for one) mails; the bank sync (`src/banksync.ts`) books a bank account's business lines from Securo. A plain Node/TypeScript service, no
framework. Follows Marceltov/engineering-conventions; the rules here win. Decisions: `docs/adr/`
(specs and plans are not committed).

## Commands

`npm test` (Vitest), `npm run lint`, `npm run typecheck`, `npm run format` / `format:check` (Prettier, 160), `npm run build`. CI
(`.github/workflows/ci.yml`): `check`, then `image` builds, starts and pushes `ghcr.io/<owner>/books-invoiceninja`.
Release: bump package.json's version, merge, tag `vX.Y.Z`: the image gets `X.Y.Z`, `X.Y` and `latest`, the release its two SBOM
files. AGPL-3.0-only; a pull request from outside waits for the CLA (`CLA.md`, `.github/workflows/cla.yml`). `SECURITY.md` says how
the repository watches (`codeql.yml`, `audit.yml`).

## Rules

- No private line reaches Invoice Ninja: a line is business only by its Securo tag, or as a sender's charge (`BOOKS_SENDER_PAYEE`) equal to exactly one routed invoice (ADR 0004).
- Nothing is booked twice: every step is stored before the next (`src/db`), and the db is checked before each write.
- When unsure, nothing is written and the owner gets one push (a notice, once per key). Matching only when certain (ADR 0005).
- The mailbox is the owner's own: only mail to the configured address is read or moved, into the folders `BOOKS_IMAP_*_FOLDER` name (ADR 0003).
- Invoice Ninja gets only the calls `allowed` in `src/invoiceninja.ts` lists; each token's company is checked before its first call. Securo is only read.
- Each job logs one result per run: `<job>: ok` / `<job>: FAILED <reason>` (conventions: job monitoring).
- Code and logs English. Pushes come from `src/copy/` (`en.ts` first, `de.ts` typed as it), picked by `BOOKS_LANGUAGE`;
  no push text outside it. Never a token, a mail's text or a transaction's text in the log.
- Only `src/db/` touches the database.
- Tests never reach the network (fakes for Invoice Ninja, Securo, the mailbox, DNS and ntfy).
- Changes are judged against `docs/values.md`; a review names the point it touches.
- The roadmap is `docs/roadmap.yml`; the pull request that finishes or changes a step updates it.
- A setting is listed in `src/config.ts`, `.env.example` and `docs/reference/settings.md` (`config.test.ts`).
- Merge only when the maintainer says so.
