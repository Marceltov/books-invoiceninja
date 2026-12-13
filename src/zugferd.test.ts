import { describe, expect, it } from "vitest";
import { ciiXml, plainPdf, zugferdPdf } from "./testing/fixtures.ts";
import { extractXml, parseInvoice } from "./zugferd.ts";

describe("extractXml", () => {
  it("finds the XML a ZUGFeRD PDF carries", async () => {
    const xml = ciiXml();
    expect(await extractXml(await zugferdPdf(xml))).toBe(xml);
    expect(await extractXml(await zugferdPdf(xml, "zugferd-invoice.xml"))).toBe(xml);
  });

  it("finds nothing in a plain PDF or in what is no PDF", async () => {
    expect(await extractXml(await plainPdf())).toBe(null);
    expect(await extractXml(new TextEncoder().encode("not a pdf"))).toBe(null);
  });
});

describe("parseInvoice", () => {
  it("reads what the router needs", () => {
    expect(parseInvoice(ciiXml())).toEqual({
      number: "DE6AB12CDEFG",
      typeCode: "380",
      date: "2026-12-14",
      seller: "Amazon EU S.à r.l.",
      total: 19.99,
      currency: "EUR",
      orderReference: "AC",
      buyerReference: null,
    });
  });

  it("reads the buyer reference and a credit note", () => {
    expect(parseInvoice(ciiXml({ order: null, buyerRef: " GX ", type: "381", total: "5.00" }))).toMatchObject({
      typeCode: "381",
      total: 5,
      orderReference: null,
      buyerReference: "GX",
    });
  });

  it("returns null for XML that is no CII invoice or lacks a number, a date or a total", () => {
    expect(parseInvoice("<Invoice/>")).toBe(null);
    expect(parseInvoice("not xml <")).toBe(null);
    expect(parseInvoice(ciiXml({ number: "" }))).toBe(null);
    expect(parseInvoice(ciiXml({ date: "2026-12-14" }))).toBe(null);
    expect(parseInvoice(ciiXml({ total: "neunzehn" }))).toBe(null);
  });
});
