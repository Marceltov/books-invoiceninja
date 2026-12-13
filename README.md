# books-invoiceninja

Books the e-invoices a supplier mails you (Amazon Business's ZUGFeRD invoices, for one) and your business bank lines from Securo into
Invoice Ninja, one company per PO number and tag. Private lines never leave home, nothing is booked twice, and what it isn't sure of
reaches you as one push. For people who book with Invoice Ninja, bank through Securo and receive e-invoices by mail.

**Docs:** [books-invoiceninja.marceltov.de](https://books-invoiceninja.marceltov.de/) ·
[What it stands for](https://books-invoiceninja.marceltov.de/values/) ·
[Setting it up](https://books-invoiceninja.marceltov.de/start/setup/)

## Running it

One container with a volume on `/data`:

```sh
docker run -d --env-file .env -v ./data:/data -p 127.0.0.1:8080:8080 ghcr.io/marceltov/books-invoiceninja:0.1
```

The settings are in [.env.example](https://github.com/Marceltov/books-invoiceninja/blob/main/.env.example) and on
[the settings page](https://books-invoiceninja.marceltov.de/reference/settings/). Without credentials it starts, answers
`GET /health` and waits.

## Developing

`npm test`, `npm run lint`, `npm run typecheck`, `npm run format`, `npm run build`; Node 26.
[Development](https://books-invoiceninja.marceltov.de/contributing/development/) says where things are.
