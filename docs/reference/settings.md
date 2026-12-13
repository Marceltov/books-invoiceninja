# Settings

Every setting is an environment variable. [`.env.example`](https://github.com/Marceltov/books-invoiceninja/blob/main/.env.example)
lists the same ones with a comment each (a test keeps the two lists and this page equal). A wrong or missing required value stops the
start and names every such variable; a missing credential only makes its job wait.

## Invoice Ninja and the companies

| Variable                              | Required     | What                                                                                                                                         |
| ------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `BOOKS_INVOICENINJA_URL`              | yes          | Invoice Ninja's address, for every company.                                                                                                  |
| `BOOKS_COMPANIES`                     | yes          | The companies, each a short key of letters and digits, separated by commas (`acme,globex`).                                                  |
| `BOOKS_COMPANY_<KEY>_NAME`            | yes          | What pushes call the company. `<KEY>` is its key in capitals.                                                                                |
| `BOOKS_COMPANY_<KEY>_TOKEN`           | for the jobs | A token of an admin of the company. Without one for every company, both jobs wait.                                                           |
| `BOOKS_COMPANY_<KEY>_ID`              | yes          | The company's id; the token must belong to it.                                                                                               |
| `BOOKS_COMPANY_<KEY>_PO`              | yes          | The PO number that routes its e-invoices to it. Differs between companies.                                                                   |
| `BOOKS_COMPANY_<KEY>_TAG`             | yes          | The Securo tag of its lines. Differs between companies.                                                                                      |
| `BOOKS_COMPANY_<KEY>_INVOICE_PATTERN` | no           | Its invoice numbers in a transfer's purpose, a regular expression (`\bRE-\d{4}-\d{4,}\b`). Without it, no credit is matched for the company. |
| `BOOKS_BANK_ACCOUNT`                  | yes          | The name of the bank account in each company the lines go to.                                                                                |

## Securo

| Variable               | Required          | What                                                           |
| ---------------------- | ----------------- | -------------------------------------------------------------- |
| `BOOKS_SECURO_URL`     | yes               | Securo's address.                                              |
| `BOOKS_SECURO_TOKEN`   | for the bank sync | An access token of the workspace, scope `transactions:read`.   |
| `BOOKS_SECURO_ACCOUNT` | for the bank sync | The account's id (a UUID).                                     |
| `BOOKS_START_DATE`     | yes               | `YYYY-MM-DD`: lines and mails before it are not the service's. |

## The mailbox and the sender

| Variable                     | Required       | What                                                                                                                                    |
| ---------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `BOOKS_IMAP_HOST`            | yes            | The mailbox's IMAPS server.                                                                                                             |
| `BOOKS_IMAP_PORT`            | no             | Default `993`.                                                                                                                          |
| `BOOKS_IMAP_USER`            | for the router | The mailbox's login.                                                                                                                    |
| `BOOKS_IMAP_PASSWORD`        | for the router | Its password.                                                                                                                           |
| `BOOKS_IMAP_FOLDER`          | no             | The folder the e-invoices arrive in. Default `INBOX`.                                                                                   |
| `BOOKS_IMAP_BOOKED_FOLDER`   | no             | Where a booked mail is moved, "/" between levels; made when missing. Default `<BOOKS_SENDER_NAME>/Booked`.                              |
| `BOOKS_IMAP_UNCLEAR_FOLDER`  | no             | Where a mail the router could not book is moved. Default `<BOOKS_SENDER_NAME>/Unclear`.                                                 |
| `BOOKS_IMAP_REJECTED_FOLDER` | no             | Where a mail without the sender's signature is moved. Default `<BOOKS_SENDER_NAME>/Rejected`.                                           |
| `BOOKS_MAIL_ADDRESS`         | yes            | The address the e-invoices are sent to; mail to any other address is never touched.                                                     |
| `BOOKS_SENDER_NAME`          | yes            | What pushes call the sender, and the parent of the default folders.                                                                     |
| `BOOKS_SENDER_DKIM_DOMAINS`  | yes            | Whose passing DKIM signature (the domain or a subdomain) makes a mail the sender's, separated by commas.                                |
| `BOOKS_SENDER_ROUTE_FIELDS`  | yes            | The fields that carry the PO number, in the order tried: `order` (`BuyerOrderReferencedDocument`), `buyer` (`BuyerReference`), or both. |
| `BOOKS_SENDER_PAYEE`         | yes            | The sender's charges on the bank account, a regular expression on payee and purpose, case ignored.                                      |

## Pushes, logs and the container

| Variable              | Required | What                                                                                    |
| --------------------- | -------- | --------------------------------------------------------------------------------------- |
| `BOOKS_LANGUAGE`      | no       | The language of the pushes: `en` or `de`. Default `en`.                                 |
| `BOOKS_NTFY_URL`      | no       | The ntfy topic for what the service could not decide. Without it, only the log says so. |
| `BOOKS_LOG_LEVEL`     | no       | Default `info`.                                                                         |
| `DATA_DIR`            | no       | Where `books-invoiceninja.sqlite` lives. Default `/data`.                               |
| `PORT`                | no       | The port `/health` is served on. Default `8080`.                                        |
| `TZ`                  | no       | Dates in the pushes. Default in the image: `Europe/Berlin`.                             |
| `PUID`, `PGID`        | no       | The owner of `/data` inside the container. Default: the owner of the mounted folder.    |
| `NODE_EXTRA_CA_CERTS` | no       | Extra CA certificates (PEM), mounted.                                                   |
