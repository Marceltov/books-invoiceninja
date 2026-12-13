// The language of the pushes, BOOKS_LANGUAGE: English unless set.
import { de } from "./de.ts";
import { en, type Copy } from "./en.ts";

export const LANGUAGES = { en, de } satisfies Record<string, Copy>;
export type Language = keyof typeof LANGUAGES;
export type { Copy, InvoiceText, LineText } from "./en.ts";
