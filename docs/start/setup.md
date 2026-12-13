# Setting it up

You need Invoice Ninja (v5) with one company per business you book, Securo with the bank account, a mailbox the e-invoices are sent
to, and a machine that runs a container. Without credentials the service still starts: it answers `GET /health` and each job logs
`<job>: waiting` until its settings are there.

## 1. Invoice Ninja

For each company:

1. **A token of an admin of the company** (_Settings → Account Management → Tokens_). The e-invoice upload checks that its user is
   an admin; the service makes only the calls listed in `src/invoiceninja.ts`, and checks the token's company before its first call.
2. **The company's id**, from the same settings page or the URL. It goes into `BOOKS_COMPANY_<KEY>_ID`.
3. **A bank account** of the same name in every company (_Settings → Bank Accounts_, a manual one). The name goes into
   `BOOKS_BANK_ACCOUNT`.

## 2. Securo

1. **An access token** of the workspace with the account, with the scope `transactions:read`, and the **account's id**.
2. **A tag per company** (`biz-acme`, `biz-globex`): a line you tag is that company's. Tagging rules in Securo do this for regular
   payees; everything untagged stays private, except the sender's charges ([how it decides](../guides/how-it-decides.md)).

## 3. The sender and the mailbox

1. **An address only for e-invoices**, such as `invoices@your-domain`, in a mailbox the service may log into over IMAPS. It reads and
   moves only mail sent to that address, into three folders it makes when missing: by default `Amazon/Booked`,
   `Amazon/Unclear` and `Amazon/Rejected` (below `BOOKS_SENDER_NAME`), or wherever `BOOKS_IMAP_BOOKED_FOLDER`,
   `BOOKS_IMAP_UNCLEAR_FOLDER` and `BOOKS_IMAP_REJECTED_FOLDER` say.
2. **The sender sends its e-invoices there.** For Amazon Business: the invoice settings of the business account, with ZUGFeRD or
   XRechnung as the format.
3. **Each company's orders carry its PO number** (`AC`, `GX`), in the field the e-invoice puts into
   `BuyerOrderReferencedDocument` or `BuyerReference`. For Amazon Business that is the PO number at checkout.
4. **The sender's settings**: its DKIM domains, the fields that carry the PO number, and the pattern of its charges on the bank
   account. For Amazon Business:

    ```sh
    BOOKS_SENDER_NAME=Amazon
    BOOKS_SENDER_DKIM_DOMAINS=amazon.de,amazon.com
    BOOKS_SENDER_ROUTE_FIELDS=order,buyer
    BOOKS_SENDER_PAYEE=amazon|amzn
    ```

## 4. Running it

```yaml
# compose.yaml
services:
    books-invoiceninja:
        image: ghcr.io/marceltov/books-invoiceninja:0.1
        restart: unless-stopped
        env_file: .env
        volumes:
            - ./data:/data
        ports:
            - "127.0.0.1:8080:8080"
```

Copy [`.env.example`](https://github.com/Marceltov/books-invoiceninja/blob/main/.env.example) to `.env`, fill it in
([every setting](../reference/settings.md)), `chmod 600 .env`, and `docker compose up -d`. Set `BOOKS_START_DATE` to the first day
the service should book: lines and mails before it were booked by hand.

## 5. Watching it

- `GET /health` says what is configured and when each job last succeeded.
- Each run logs one line per job: `router: ok`, `bank-sync: ok`, or `<job>: FAILED <reason>`. An alert on a missing `ok` (an hour
  for the router, three for the bank sync) or on `FAILED` tells you when it stops.
- What it could not decide reaches `BOOKS_NTFY_URL` as one push per run.
