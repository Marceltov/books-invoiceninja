// What the owner reads: the pushes, in English. Every other language is typed as this module (conventions:
// language), so a text missing from one fails the typecheck. The texts take their values as arguments and write nothing of their own
// into the log.

/** A bank line as the pushes name it: its date, amount and payee (null: a line no longer in Securo, named without one). */
export type LineText = { date: string; amount: number; payee: string | null };
/** An invoice as the pushes name it. */
export type InvoiceText = { number: string; seller: string; amount: number };

const money = (n: number) => `€${n.toFixed(2)}`;
const line = (l: LineText) => `The line of ${l.date} over ${money(l.amount)}${l.payee === null ? "" : ` (${l.payee || "no payee"})`}`;
const invoice = (i: InvoiceText) => `${i.number} (${i.seller}, ${money(i.amount)})`;

export const en = {
  /** The push's title, per job. */
  titles: { router: "E-invoices", "bank-sync": "Bank lines" },
  stuck: (since: Date, reason: string) => `Not getting through since ${since.toLocaleString("en-GB")}: ${reason}`,

  noExpense: (i: InvoiceText, company: string) =>
    `Invoice ${invoice(i)} was uploaded to ${company} a day ago, but there is no expense with its number. Please look in Invoice Ninja.`,
  rejected: (address: string, sender: string, subject: string, folder: string) =>
    `Mail to ${address} without a valid signature of ${sender} ("${subject}"): not booked, moved to ${folder}.`,
  noEInvoice: (sender: string, subject: string) => `Mail from ${sender} without a readable e-invoice ("${subject}")`,
  creditNote: (i: InvoiceText) => `Credit note ${invoice(i)}`,
  otherType: (code: string, i: InvoiceText) => `Document of type ${code || "?"} ${invoice(i)}`,
  unknownPo: (i: InvoiceText, po: string | null) => `Invoice ${invoice(i)} with PO number "${po ?? "none"}", which fits no company`,
  unclear: (problems: string[], folder: string) => `${problems.join("; ")}: not booked, moved to ${folder}. Please book by hand.`,
  otherCompany: (number: string, seller: string, now: string, booked: string) =>
    `Invoice ${number} (${seller}) came again, this time with the PO number of ${now}; it is booked in ${booked}. Nothing changed.`,

  severalTags: (l: LineText, tags: string[]) => `${line(l)} carries several tags (${tags.join(", ")}): not booked. Please remove all but one in Securo.`,
  notEuro: (l: LineText, currency: string) => `${line(l)} is not in euros (${currency}): not booked. Please add it by hand.`,
  ambiguous: (sender: string, l: LineText, numbers: string[], rivals: boolean) =>
    `${line(l)}, a charge of ${sender}, fits no single invoice (${numbers.join(", ")}${rivals ? "; other charges fit too" : ""}): it stays private until it is tagged in Securo.`,
  duplicate: (l: LineText, company: string) =>
    `${line(l)} is in ${company} already (same date, same amount): not added again. If they are two, please add it by hand.`,
  gone: (l: LineText, company: string) => `${line(l)} is booked in ${company} but no longer in Securo. Nothing deleted; please check by hand.`,
  untagged: (l: LineText, company: string, tag: string) =>
    `${line(l)} is booked in ${company} but no longer carries the tag ${tag} in Securo. Nothing deleted; please check by hand.`,
};

export type Copy = typeof en;
