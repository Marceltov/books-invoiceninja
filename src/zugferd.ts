// ZUGFeRD / Factur-X: the CII XML an e-invoice PDF carries as an embedded file, and the few fields the router reads from it. Nothing
// else of the invoice is interpreted here; Invoice Ninja parses the whole file again when it is uploaded.
import { XMLParser } from "fast-xml-parser";
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString, type PDFObject } from "@cantoo/pdf-lib";

export type EInvoice = {
  number: string;
  /** UNTDID 1001: 380 invoice, 381 credit note, … */
  typeCode: string;
  /** ISO date. */
  date: string;
  seller: string;
  total: number;
  currency: string;
  /** BuyerOrderReferencedDocument/IssuerAssignedID: where Amazon Business, for one, puts the PO number. */
  orderReference: string | null;
  /** BuyerReference, the other place a PO number may be. */
  buyerReference: string | null;
};

const text = (o: PDFObject | undefined): string | null => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : null);

/** The embedded files of a name tree node: [name, file spec] pairs, its kids walked too. */
function embedded(node: PDFDict | undefined, out: { name: string; spec: PDFDict }[], depth = 0): void {
  if (!node || depth > 10) return;
  const names = node.lookupMaybe(PDFName.of("Names"), PDFArray);
  for (let i = 0; names && i + 1 < names.size(); i += 2) {
    const spec = names.lookup(i + 1);
    const name = text(names.lookup(i));
    if (spec instanceof PDFDict && name !== null) out.push({ name, spec });
  }
  const kids = node.lookupMaybe(PDFName.of("Kids"), PDFArray);
  for (let i = 0; kids && i < kids.size(); i++) {
    const kid = kids.lookup(i);
    if (kid instanceof PDFDict) embedded(kid, out, depth + 1);
  }
}

/** The CII XML embedded in a PDF (the first embedded .xml file), or null when there is none or it is no PDF. */
export async function extractXml(pdf: Uint8Array): Promise<string | null> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(pdf, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
  } catch {
    return null;
  }
  const root = doc.catalog.lookupMaybe(PDFName.of("Names"), PDFDict)?.lookupMaybe(PDFName.of("EmbeddedFiles"), PDFDict);
  const files: { name: string; spec: PDFDict }[] = [];
  embedded(root, files);
  for (const { name, spec } of files) {
    const file = text(spec.lookup(PDFName.of("UF"))) ?? text(spec.lookup(PDFName.of("F"))) ?? name;
    if (!/\.xml$/i.test(file)) continue;
    const stream = spec.lookupMaybe(PDFName.of("EF"), PDFDict)?.lookup(PDFName.of("F"));
    if (!(stream instanceof PDFRawStream)) continue;
    try {
      return new TextDecoder().decode(decodePDFRawStream(stream).decode());
    } catch {
      continue;
    }
  }
  return null;
}

const parser = new XMLParser({ removeNSPrefix: true, ignoreAttributes: false, parseTagValue: false, trimValues: true });

/** An element's text, whether it has attributes or not. */
function value(v: unknown): string | null {
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "object" && v !== null && "#text" in v) return value((v as { "#text": unknown })["#text"]);
  return null;
}

/** The first of several, or the one. */
const first = (v: unknown): unknown => (Array.isArray(v) ? v[0] : v);
const at = (o: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>((cur, k) => (typeof cur === "object" && cur !== null ? first((cur as Record<string, unknown>)[k]) : undefined), o);

/** The router's fields of a CII invoice, or null when it is none or lacks a number, a date or a total. */
export function parseInvoice(xml: string): EInvoice | null {
  let doc: unknown;
  try {
    doc = parser.parse(xml);
  } catch {
    return null;
  }
  const inv = at(doc, "CrossIndustryInvoice");
  if (!inv) return null;
  const agreement = at(inv, "SupplyChainTradeTransaction", "ApplicableHeaderTradeAgreement");
  const settlement = at(inv, "SupplyChainTradeTransaction", "ApplicableHeaderTradeSettlement");
  const number = value(at(inv, "ExchangedDocument", "ID"));
  const day = value(at(inv, "ExchangedDocument", "IssueDateTime", "DateTimeString"));
  const totalText = value(at(settlement, "SpecifiedTradeSettlementHeaderMonetarySummation", "GrandTotalAmount"));
  const total = totalText !== null && /^-?\d+(\.\d+)?$/.test(totalText) ? Number(totalText) : null;
  if (!number || !day || !/^\d{8}$/.test(day) || total === null) return null;
  return {
    number,
    typeCode: value(at(inv, "ExchangedDocument", "TypeCode")) ?? "",
    date: `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`,
    seller: value(at(agreement, "SellerTradeParty", "Name")) ?? "",
    total,
    currency: value(at(settlement, "InvoiceCurrencyCode")) ?? "EUR",
    orderReference: value(at(agreement, "BuyerOrderReferencedDocument", "IssuerAssignedID")),
    buyerReference: value(at(agreement, "BuyerReference")),
  };
}
