import { beforeEach, describe, expect, it } from "vitest";
import { runJob } from "./jobs.ts";
import type { Mail } from "./mailbox.ts";
import { route } from "./router.ts";
import { testResolver } from "./testing/dkim.ts";
import { ciiXml, plainPdf, zugferdPdf, type InvoiceFields } from "./testing/fixtures.ts";
import { testRuntime } from "./testing/runtime.ts";
import { invoiceMail, fakeInvoiceNinja, fakeMailbox } from "./testing/services.ts";

let rt: ReturnType<typeof testRuntime>;
let ninja: ReturnType<typeof fakeInvoiceNinja>;
let box: ReturnType<typeof fakeMailbox>;

const pdfOf = async (f: InvoiceFields = {}) => ({ name: "Rechnung.pdf", type: "application/pdf", content: await zugferdPdf(ciiXml(f)) });
const runRouter = () => runJob(rt, "router", true, (run) => route(rt, run, { openMailbox: async () => box.box, resolver: testResolver }));
const pushed = () => ninja.pushes().map((c) => String(c.body));

async function start(mails: Mail[], env: Record<string, string> = {}) {
  rt = testRuntime(env);
  ninja = fakeInvoiceNinja();
  rt.fetch = ninja.fetch;
  box = fakeMailbox(mails);
}

describe("the router", () => {
  beforeEach(async () => start([await invoiceMail(1, [await pdfOf({ number: "INV-1", order: "AC" })])]));

  it("uploads an invoice to the company of its PO number, and moves the mail once the expense is there", async () => {
    expect(await runRouter()).toBe(true);
    expect(ninja.state.uploads).toEqual([{ company: "acme", name: "INV-1.pdf" }]);
    expect(rt.store.invoice("amazon eu s.à r.l.|inv-1")).toMatchObject({ company: "acme", state: "uploaded", amount: 19.99, date: "2026-12-14" });
    expect(box.moved).toEqual([]);

    await ninja.process();
    await runRouter();
    expect(rt.store.invoice("amazon eu s.à r.l.|inv-1")).toMatchObject({ state: "booked", expense_id: "exp1" });
    expect(box.moved).toEqual([{ uid: 1, to: "booked" }]);
    expect(ninja.state.uploads).toHaveLength(1);
    expect(pushed()).toEqual([]);
  });

  it("routes GX to Globex, also from the buyer reference", async () => {
    await start([await invoiceMail(1, [await pdfOf({ number: "INV-2", order: null, buyerRef: "gx" })])]);
    await runRouter();
    expect(ninja.state.uploads).toEqual([{ company: "globex", name: "INV-2.pdf" }]);
  });

  it("books a re-sent invoice once, and a mail whose invoice is in Invoice Ninja already without uploading", async () => {
    await runRouter();
    await ninja.process();
    await runRouter();
    box.mails.push(await invoiceMail(2, [await pdfOf({ number: "INV-1", order: "AC" })], { messageId: "again@amazon.de" }));
    await runRouter();
    expect(ninja.state.uploads).toHaveLength(1);
    expect(box.moved).toEqual([
      { uid: 1, to: "booked" },
      { uid: 2, to: "booked" },
    ]);

    ninja.state.expenses.globex.push({ id: "hand1", amount: 7.5, date: "2026-12-14", transaction_reference: "INV-9", vendor_id: "v" });
    box.mails.push(await invoiceMail(3, [await pdfOf({ number: "INV-9", order: "GX", total: "7.50" })]));
    await runRouter();
    expect(ninja.state.uploads).toHaveLength(1);
    expect(rt.store.invoice("amazon eu s.à r.l.|inv-9")).toMatchObject({ state: "booked", expense_id: "hand1" });
  });

  it("uploads again after a crash between storing and uploading, without booking twice", async () => {
    ninja.state.failUpload = true;
    expect(await runRouter()).toBe(false);
    expect(rt.store.invoice("amazon eu s.à r.l.|inv-1")).toMatchObject({ state: "uploading" });
    ninja.state.failUpload = false;
    await runRouter();
    await ninja.process();
    await runRouter();
    expect(ninja.state.uploads).toHaveLength(1);
    expect(ninja.state.expenses["acme"]).toHaveLength(1);
    expect(box.moved).toEqual([{ uid: 1, to: "booked" }]);
  });

  it("puts a mail without a known PO, a credit note or no e-invoice into the unclear folder and tells the owner once", async () => {
    await start([
      await invoiceMail(1, [await pdfOf({ number: "INV-3", order: "XY" })]),
      await invoiceMail(2, [await pdfOf({ number: "GS-1", type: "381", order: "AC" })]),
      await invoiceMail(3, [{ name: "Rechnung.pdf", type: "application/pdf", content: await plainPdf() }]),
      await invoiceMail(4, [await pdfOf({ number: "INV-4", order: null })]),
    ]);
    await runRouter();
    expect(ninja.state.uploads).toEqual([]);
    expect(box.moved.map((m) => m.to)).toEqual(["unclear", "unclear", "unclear", "unclear"]);
    expect(pushed()).toHaveLength(1);
    const text = pushed()[0]!;
    expect(text).toMatch(/Rechnung INV-3 .* PO-Nummer „XY“/);
    expect(text).toMatch(/Gutschrift GS-1/);
    expect(text).toMatch(/ohne lesbare E-Rechnung/);
    expect(text).toMatch(/INV-4 .* PO-Nummer „keine“/);
    await runRouter();
    expect(pushed()).toHaveLength(1);
  });

  it("rejects a mail that Amazon didn't sign, without reading its invoice", async () => {
    await start([await invoiceMail(1, [await pdfOf()], { signer: null }), await invoiceMail(2, [await pdfOf()], { signer: "amazon-rechnung.example" })]);
    await runRouter();
    expect(ninja.state.uploads).toEqual([]);
    expect(box.moved.map((m) => m.to)).toEqual(["rejected", "rejected"]);
    expect(pushed()[0]).toMatch(/ohne gültige Signatur von Amazon/);
  });

  it("moves a decided mail again when moving failed", async () => {
    await start([await invoiceMail(1, [await pdfOf({ order: "XY" })])]);
    box.failMoves(true);
    expect(await runRouter()).toBe(false);
    box.failMoves(false);
    await runRouter();
    expect(box.moved).toEqual([{ uid: 1, to: "unclear" }]);
    expect(pushed()).toHaveLength(1);
  });

  it("tells the owner once when an upload has no expense after a day", async () => {
    await runRouter();
    rt.now("2026-12-14T09:00:00Z");
    await runRouter();
    rt.now("2026-12-14T10:00:00Z");
    await runRouter();
    expect(pushed()).toHaveLength(1);
    expect(pushed()[0]).toMatch(/INV-1 .* seit einem Tag bei Acme hochgeladen/);
  });

  it("takes an XML invoice attached as it is", async () => {
    await start([await invoiceMail(1, [{ name: "invoice.xml", type: "application/xml", content: ciiXml({ number: "X-1", order: "GX" }) }])]);
    await runRouter();
    expect(ninja.state.uploads).toEqual([{ company: "globex", name: "X-1.xml" }]);
  });
});

describe("the router with another sender", () => {
  const supplier = { BOOKS_SENDER_NAME: "Supplier", BOOKS_SENDER_DKIM_DOMAINS: "supplier.example", BOOKS_SENDER_ROUTE_FIELDS: "buyer" };
  const from = "Supplier <billing@supplier.example>";

  it("books what that sender signed, routed by its buyer reference only", async () => {
    await start(
      [
        await invoiceMail(1, [await pdfOf({ number: "S-1", order: "AC", buyerRef: "GX" })], { from, signer: "mail.supplier.example" }),
        await invoiceMail(2, [await pdfOf({ number: "S-2", order: "AC", buyerRef: null })], { from, signer: "supplier.example" }),
      ],
      supplier,
    );
    await runRouter();
    expect(ninja.state.uploads).toEqual([{ company: "globex", name: "S-1.pdf" }]);
    expect(box.moved).toEqual([{ uid: 2, to: "unclear" }]);
    expect(pushed()[0]).toMatch(/S-2 .* PO-Nummer „keine“.* in Supplier\/Unclear/);
  });

  it("rejects Amazon's mail, which that sender didn't sign", async () => {
    await start([await invoiceMail(1, [await pdfOf({ order: "AC" })])], supplier);
    await runRouter();
    expect(ninja.state.uploads).toEqual([]);
    expect(box.moved.map((m) => m.to)).toEqual(["rejected"]);
    expect(pushed()[0]).toMatch(/ohne gültige Signatur von Supplier .* in Supplier\/Rejected/);
  });

  it("names the folder the settings give", async () => {
    await start([await invoiceMail(1, [await pdfOf({ order: "XY" })], { from, signer: "supplier.example" })], {
      ...supplier,
      BOOKS_IMAP_UNCLEAR_FOLDER: "Rechnungen/Unklar",
    });
    await runRouter();
    expect(box.moved).toEqual([{ uid: 1, to: "unclear" }]);
    expect(pushed()[0]).toMatch(/in Rechnungen\/Unklar\. Bitte von Hand buchen/);
  });
});
