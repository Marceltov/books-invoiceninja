# Development

A plain Node and TypeScript service, no framework. Node 26.

```sh
npm ci
npm test           # Vitest; no test reaches the network
npm run lint
npm run typecheck
npm run format     # Prettier, 160 columns
npm run build
```

The docs: `uvx --with mkdocs-material==9.7.7 --with 'mkdocs<2' mkdocs serve`.

## Where things are

| Path                              | What                                                            |
| --------------------------------- | --------------------------------------------------------------- |
| `src/router.ts`                   | The router: signature, e-invoice, PO number, upload.            |
| `src/banksync.ts`, `src/match.ts` | The bank sync and the matching.                                 |
| `src/config.ts`                   | Every setting (`VARIABLES`), checked at start.                  |
| `src/copy/`                       | Every text the owner reads, `en.ts` first, `de.ts` typed as it. |
| `src/db/`                         | The only code that touches the database.                        |
| `src/testing/`                    | Fakes for Invoice Ninja, Securo, the mailbox, DNS and ntfy.     |

## Rules for a change

- It is judged against [the values](../values.md); a review names the point it touches.
- A new setting goes into `src/config.ts`, `.env.example` and [Settings](../reference/settings.md) (a test checks all three).
- A new text goes into every module in `src/copy/`.
- The pull request that finishes or changes a step of [the roadmap](../roadmap.md) updates `docs/roadmap.yml`.
