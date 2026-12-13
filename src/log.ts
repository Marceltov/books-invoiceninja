// The service's log: pino, JSON on stdout, English. Never a token, a mail's content or a transaction's text.
// BOOKS_LOG_LEVEL (pino's levels: debug, info, warn, error, silent) defaults to info.
import pino from "pino";

export const log = pino({ base: { app: "books-invoiceninja" }, level: process.env.BOOKS_LOG_LEVEL || "info" });
