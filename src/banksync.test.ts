import { beforeEach, describe, expect, it } from "vitest";
import { syncBank } from "./banksync.ts";
import { runJob } from "./jobs.ts";
import { testRuntime } from "./testing/runtime.ts";
import { fakeInvoiceNinja, fakeSecuro, route, type FakeLine } from "./testing/services.ts";

let rt: ReturnType<typeof testRuntime>;
let ninja: ReturnType<typeof fakeInvoiceNinja>;
let securo: ReturnType<typeof fakeSecuro>;

const sync = () => runJob(rt, "bank-sync", true, (run) => syncBank(rt, run));
const pushed = () => ninja.pushes().map((c) => String(c.body));
const line = (l: Partial<FakeLine> & { id: string }): FakeLine => ({ date: "2026-10-12", amount: 12.97, type: "debit", payee: "Hetzner Online GmbH", ...l });

function start(lines: FakeLine[], env: Record<string, string> = {}) {
  rt = testRuntime(env);
  ninja = fakeInvoiceNinja();
  securo = fakeSecuro(lines);
  rt.fetch = route(["http://securo.test:8000/", securo.fetch], ["https://", ninja.fetch]);
}

function bookedInvoice(key: string, company: "acme" | "globex", amount: number, date: string) {
  rt.store.insertInvoice(
    {
      key,
      company,
      number: key.toUpperCase(),
      seller: "Amazon",
      date,
      amount,
      currency: "EUR",
      message_id: `m-${key}`,
      state: "booked",
      expense_id: `exp-${key}`,
      uploaded_at: null,
    },
    "2026-12-13T09:00:00Z",
  );
}

describe("the bank sync", () => {
  beforeEach(() =>
    start([
      line({ id: "a", tags: ["biz-globex"], description: "Invoice 083001211969", notes: "Customer No. K0512067026" }),
      line({ id: "b", date: "2026-10-13", amount: 9.91, type: "credit", payee: "Kunde", description: "AC-RE-2026-0009", tags: ["biz-acme"] }),
      line({ id: "p", date: "2026-10-14", amount: 54.2, payee: "REWE", tags: [] }),
      line({ id: "old", date: "2026-10-04", amount: 1, tags: ["biz-acme"] }),
    ]),
  );

  it("books tagged lines into their company's Main account, and nothing private or from before the start date", async () => {
    expect(await sync()).toBe(true);
    expect(ninja.state.transactions.globex).toEqual([
      expect.objectContaining({
        bank_integration_id: "bankglobex",
        amount: 12.97,
        date: "2026-10-12",
        base_type: "DEBIT",
        participant_name: "Hetzner Online GmbH",
        description: "Hetzner Online GmbH: Invoice 083001211969 · Customer No. K0512067026 [securo:a]",
      }),
    ]);
    expect(ninja.state.transactions["acme"]).toEqual([expect.objectContaining({ amount: 9.91, base_type: "CREDIT", date: "2026-10-13" })]);
    expect(rt.store.line("a")).toMatchObject({ company: "globex", source: "tag", state: "stored", bank_transaction_id: "bt1" });
    expect(rt.store.line("p")).toBe(undefined);
    expect(JSON.stringify(ninja.calls)).not.toMatch(/REWE|54\.2/);
    expect(pushed()).toEqual([]);
  });

  it("books nothing twice, after a second run or a crash before the answer", async () => {
    await sync();
    await sync();
    expect(ninja.state.transactions.globex).toHaveLength(1);

    start([line({ id: "c", tags: ["biz-acme"] })]);
    rt.store.insertLine(
      {
        securo_id: "c",
        company: "acme",
        source: "tag",
        invoice_key: null,
        date: "2026-10-12",
        amount: 12.97,
        base_type: "DEBIT",
        state: "storing",
        bank_transaction_id: null,
        matched: null,
      },
      "x",
    );
    ninja.state.transactions["acme"].push({
      id: "bt9",
      amount: 12.97,
      date: "2026-10-12",
      base_type: "DEBIT",
      description: "Hetzner [securo:c]",
      status_id: "1",
      expense_id: "",
      invoice_ids: "",
    });
    await sync();
    expect(ninja.state.transactions["acme"]).toHaveLength(1);
    expect(rt.store.line("c")).toMatchObject({ state: "stored", bank_transaction_id: "bt9" });
  });

  it("stores again when the call failed, since nothing was made", async () => {
    ninja.state.failStore = true;
    expect(await sync()).toBe(false);
    expect(rt.store.line("a")).toMatchObject({ state: "storing" });
    ninja.state.failStore = false;
    await sync();
    expect(ninja.state.transactions.globex).toHaveLength(1);
    expect(rt.store.line("a")).toMatchObject({ state: "stored" });
  });

  it("leaves a line alone that the company has already, and tells the owner once", async () => {
    ninja.state.transactions.globex.push({
      id: "hand",
      amount: 12.97,
      date: "2026-10-12",
      base_type: "DEBIT",
      description: "von Hand",
      status_id: "3",
      expense_id: "e",
      invoice_ids: "",
    });
    await sync();
    await sync();
    expect(ninja.state.transactions.globex).toHaveLength(1);
    expect(rt.store.line("a")).toMatchObject({ state: "duplicate" });
    expect(pushed()).toHaveLength(1);
    expect(pushed()[0]).toMatch(/Umsatz vom 2026-10-12 über 12,97 € \(Hetzner Online GmbH\) gibt es bei Globex schon/);
  });

  it("books two real lines of the same day and amount both", async () => {
    start([line({ id: "s1", tags: ["biz-globex"] }), line({ id: "s2", tags: ["biz-globex"] })]);
    await sync();
    expect(ninja.state.transactions.globex.map((t) => t.description)).toEqual([
      expect.stringMatching(/\[securo:s1\]$/),
      expect.stringMatching(/\[securo:s2\]$/),
    ]);
    expect(pushed()).toEqual([]);
  });

  it("books a line with several tags nowhere", async () => {
    start([line({ id: "x", tags: ["biz-acme", "biz-globex"] })]);
    await sync();
    expect([ninja.state.transactions["acme"], ninja.state.transactions.globex]).toEqual([[], []]);
    expect(pushed()[0]).toMatch(/trägt mehrere Tags \(biz-acme, biz-globex\)/);
  });

  it("tells once when a booked line lost its tag or left Securo, and deletes nothing", async () => {
    await sync();
    securo.lines[0]!.tags = [];
    securo.lines.splice(1, 1);
    await sync();
    await sync();
    expect(ninja.state.transactions.globex).toHaveLength(1);
    expect(pushed()).toHaveLength(1);
    expect(pushed()[0]).toMatch(/trägt in Securo aber nicht mehr den Tag biz-globex/);
    expect(pushed()[0]).toMatch(/9,91 € ist bei Acme gebucht, in Securo aber nicht mehr da/);
  });

  it("works with one company: a line tagged for a company not configured stays private", async () => {
    start([line({ id: "a1", tags: ["biz-acme"] }), line({ id: "g1", tags: ["biz-globex"] })], { BOOKS_COMPANIES: "acme" });
    await sync();
    expect(ninja.state.transactions.acme).toHaveLength(1);
    expect(ninja.state.transactions.globex).toEqual([]);
    expect(rt.store.line("g1")).toBe(undefined);
  });

  it("refuses a line not in euros", async () => {
    start([line({ id: "u", tags: ["biz-acme"], currency: "USD" })]);
    await sync();
    expect(ninja.state.transactions["acme"]).toEqual([]);
    expect(pushed()[0]).toMatch(/nicht in Euro \(USD\)/);
  });
});

describe("the sender's charges (Amazon's here)", () => {
  const amazon = (id: string, amount: number, date: string): FakeLine =>
    line({ id, amount, date, payee: "AMZN MKTP DE", description: "303-3320023 AMZN Mktp DE" });

  it("books an untagged charge into the company of the one invoice it equals", async () => {
    start([amazon("z1", 19.99, "2026-12-16"), amazon("z2", 19.99, "2026-12-30")]);
    bookedInvoice("inv-1", "acme", 19.99, "2026-12-14");
    await sync();
    expect(ninja.state.transactions["acme"]).toEqual([expect.objectContaining({ amount: 19.99, date: "2026-12-16", participant_name: "AMZN MKTP DE" })]);
    expect(rt.store.line("z1")).toMatchObject({ company: "acme", source: "sender", invoice_key: "inv-1" });
    expect(rt.store.line("z2")).toBe(undefined);
    expect(pushed()).toEqual([]);
  });

  it("keeps a charge private that equals no invoice, or one before its invoice", async () => {
    start([amazon("z1", 5, "2026-12-16"), amazon("z2", 19.99, "2026-12-13")]);
    bookedInvoice("inv-1", "acme", 19.99, "2026-12-14");
    await sync();
    expect([ninja.state.transactions["acme"], ninja.state.transactions.globex]).toEqual([[], []]);
    expect(pushed()).toEqual([]);
  });

  it("keeps it private and tells once when it isn't certain which invoice or which charge", async () => {
    start([amazon("z1", 19.99, "2026-12-16")]);
    bookedInvoice("inv-1", "acme", 19.99, "2026-12-14");
    bookedInvoice("inv-2", "globex", 19.99, "2026-12-15");
    await sync();
    await sync();
    expect([ninja.state.transactions["acme"], ninja.state.transactions.globex]).toEqual([[], []]);
    expect(pushed()).toHaveLength(1);
    expect(pushed()[0]).toMatch(/passt nicht eindeutig zu einer Rechnung \(INV-1, INV-2\)/);

    start([amazon("z1", 19.99, "2026-12-16"), amazon("z2", 19.99, "2026-12-17")]);
    bookedInvoice("inv-1", "acme", 19.99, "2026-12-14");
    await sync();
    expect(ninja.state.transactions["acme"]).toEqual([]);
    expect(pushed()[0]).toMatch(/andere Abbuchungen passen auch/);
  });

  it("books a charge that waited for its invoice once the invoice is booked", async () => {
    start([amazon("z1", 19.99, "2026-12-16")]);
    await sync();
    expect(ninja.state.transactions["acme"]).toEqual([]);
    bookedInvoice("inv-1", "acme", 19.99, "2026-12-14");
    await sync();
    expect(ninja.state.transactions["acme"]).toHaveLength(1);
  });
  it("knows the sender's charges by BOOKS_SENDER_PAYEE only", async () => {
    start([amazon("z1", 19.99, "2026-12-16"), line({ id: "s1", amount: 19.99, date: "2026-12-16", payee: "Supplier GmbH" })], {
      BOOKS_SENDER_NAME: "Supplier",
      BOOKS_SENDER_PAYEE: "supplier gmbh",
    });
    bookedInvoice("inv-1", "acme", 19.99, "2026-12-14");
    await sync();
    expect(ninja.state.transactions["acme"]).toEqual([expect.objectContaining({ participant_name: "Supplier GmbH" })]);
    expect(rt.store.line("z1")).toBe(undefined);
  });
});
