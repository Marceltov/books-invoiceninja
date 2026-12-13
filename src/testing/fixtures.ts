// Test material: a ZUGFeRD/Factur-X invoice as Amazon Business sends it (CII XML, here written by hand with the fields the router
// reads), the same XML inside a PDF, and a mail carrying it.
import { PDFDocument } from "@cantoo/pdf-lib";

export type InvoiceFields = {
  number?: string;
  type?: string;
  date?: string;
  seller?: string;
  total?: string;
  currency?: string;
  order?: string | null;
  buyerRef?: string | null;
};

export function ciiXml(f: InvoiceFields = {}): string {
  const order = f.order === undefined ? "AC" : f.order;
  const buyerRef = f.buyerRef ?? null;
  return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>${f.number ?? "DE6AB12CDEFG"}</ram:ID>
    <ram:TypeCode>${f.type ?? "380"}</ram:TypeCode>
    <ram:IssueDateTime><udt:DateTimeString format="102">${f.date ?? "20261214"}</udt:DateTimeString></ram:IssueDateTime>
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>
    <ram:ApplicableHeaderTradeAgreement>
      ${buyerRef === null ? "" : `<ram:BuyerReference>${buyerRef}</ram:BuyerReference>`}
      <ram:SellerTradeParty><ram:Name>${f.seller ?? "Amazon EU S.à r.l."}</ram:Name></ram:SellerTradeParty>
      <ram:BuyerTradeParty><ram:Name>Globex</ram:Name></ram:BuyerTradeParty>
      ${order === null ? "" : `<ram:BuyerOrderReferencedDocument><ram:IssuerAssignedID>${order}</ram:IssuerAssignedID></ram:BuyerOrderReferencedDocument>`}
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>${f.currency ?? "EUR"}</ram:InvoiceCurrencyCode>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:TaxBasisTotalAmount>16.80</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">3.19</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>${f.total ?? "19.99"}</ram:GrandTotalAmount>
        <ram:DuePayableAmount>${f.total ?? "19.99"}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`;
}

/** A PDF with the XML attached as factur-x.xml, as ZUGFeRD 2 / Factur-X embed it. */
export async function zugferdPdf(xml: string, name = "factur-x.xml"): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage();
  await doc.attach(new TextEncoder().encode(xml), name, { mimeType: "text/xml", description: "Factur-X" });
  return doc.save();
}

/** A plain PDF without an embedded invoice. */
export async function plainPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage();
  return doc.save();
}
