// What the owner reads, in German: typed as the English module (src/copy/en.ts), so every text is here too.
import type { Copy, InvoiceText, LineText } from "./en.ts";

const money = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;
const line = (l: LineText) => `Umsatz vom ${l.date} über ${money(l.amount)}${l.payee === null ? "" : ` (${l.payee || "ohne Empfänger"})`}`;
const invoice = (i: InvoiceText) => `${i.number} (${i.seller}, ${money(i.amount)})`;

export const de: Copy = {
  titles: { router: "E-Rechnungen", "bank-sync": "Bankumsätze" },
  stuck: (since, reason) => `Läuft seit ${since.toLocaleString("de-DE")} nicht durch: ${reason}`,

  noExpense: (i, company) =>
    `Rechnung ${invoice(i)} ist seit einem Tag bei ${company} hochgeladen, aber keine Ausgabe mit dieser Nummer ist da. Bitte in Invoice Ninja nachsehen.`,
  rejected: (address, sender, subject, folder) => `Mail an ${address} ohne gültige Signatur von ${sender} („${subject}“): nicht gebucht, in ${folder}.`,
  noEInvoice: (sender, subject) => `Mail von ${sender} ohne lesbare E-Rechnung („${subject}“)`,
  creditNote: (i) => `Gutschrift ${invoice(i)}`,
  otherType: (code, i) => `Beleg der Art ${code || "?"} ${invoice(i)}`,
  unknownPo: (i, po) => `Rechnung ${invoice(i)} mit PO-Nummer „${po ?? "keine"}“, die zu keiner Firma passt`,
  unclear: (problems, folder) => `${problems.join("; ")}: nicht gebucht, in ${folder}. Bitte von Hand buchen.`,
  otherCompany: (number, seller, now, booked) =>
    `Rechnung ${number} (${seller}) kam noch einmal, diesmal mit der PO-Nummer von ${now}; gebucht ist sie bei ${booked}. Nichts geändert.`,

  severalTags: (l, tags) => `${line(l)} trägt mehrere Tags (${tags.join(", ")}): nicht gebucht. Bitte in Securo bis auf einen entfernen.`,
  notEuro: (l, currency) => `${line(l)} ist nicht in Euro (${currency}): nicht gebucht. Bitte von Hand anlegen.`,
  ambiguous: (sender, l, numbers, rivals) =>
    `${line(l)}, eine Abbuchung von ${sender}, passt nicht eindeutig zu einer Rechnung (${numbers.join(", ")}${rivals ? "; andere Abbuchungen passen auch" : ""}): bleibt privat, bis er in Securo getaggt ist.`,
  duplicate: (l, company) =>
    `${line(l)} gibt es bei ${company} schon (gleiches Datum, gleicher Betrag): nicht noch einmal angelegt. Sind es doch zwei, bitte von Hand anlegen.`,
  gone: (l, company) => `${line(l)} ist bei ${company} gebucht, in Securo aber nicht mehr da. Nichts gelöscht; bitte von Hand prüfen.`,
  untagged: (l, company, tag) =>
    `${line(l)} ist bei ${company} gebucht, trägt in Securo aber nicht mehr den Tag ${tag}. Nichts gelöscht; bitte von Hand prüfen.`,
};
