import { describe, expect, it } from "vitest";
import { syncBank } from "./banksync.ts";
import { loadConfig } from "./config.ts";
import { runJob } from "./jobs.ts";
import { invoiceNumbers } from "./match.ts";
import { testRuntime, TEST_ENV } from "./testing/runtime.ts";
import { fakeInvoiceNinja, fakeSecuro, route, type FakeLine } from "./testing/services.ts";

let rt: ReturnType<typeof testRuntime>;
let ninja: ReturnType<typeof fakeInvoiceNinja>;

const sync = () => runJob(rt, "bank-sync", true, (run) => syncBank(rt, run));

function start(lines: FakeLine[], env: Record<string, string> = {}) {
  rt = testRuntime(env);
  rt.now("2026-12-20T09:00:00Z");
  ninja = fakeInvoiceNinja();
  rt.fetch = route(["http://securo.test:8000/", fakeSecuro(lines).fetch], ["https://", ninja.fetch]);
}

const credit = (id: string, purpose: string, amount = 9.91, date = "2026-12-10"): FakeLine => ({
  id,
  date,
  amount,
  type: "credit",
  payee: "Kunde",
  description: purpose,
  tags: ["biz-acme"],
});

describe("matching an Amazon charge", () => {
  it("links it to the expense of its invoice", async () => {
    start([{ id: "z1", date: "2026-12-16", amount: 19.99, type: "debit", payee: "AMZN MKTP DE" }]);
    rt.store.insertInvoice(
      {
        key: "inv-1",
        company: "acme",
        number: "INV-1",
        seller: "Amazon",
        date: "2026-12-14",
        amount: 19.99,
        currency: "EUR",
        message_id: "m",
        state: "booked",
        expense_id: "exp7",
        uploaded_at: null,
      },
      "x",
    );
    ninja.state.expenses["acme"].push({ id: "exp7", amount: 19.99, date: "2026-12-14", transaction_reference: "INV-1", vendor_id: "amazon" });
    await sync();
    expect(ninja.state.transactions["acme"][0]).toMatchObject({ status_id: "3", expense_id: "exp7" });
    expect(rt.store.line("z1")).toMatchObject({ matched: "expense" });
    await sync();
    expect(ninja.state.matches).toHaveLength(1);
  });
});

describe("matching a credit to an invoice", () => {
  it("records the payment of the one sent invoice its purpose names, when the amount is its balance", async () => {
    start([credit("c1", "Rechnung AC-RE-2026-0009 danke")]);
    ninja.state.invoices["acme"].push({ id: "i9", number: "AC-RE-2026-0009", status_id: "2", balance: 9.91 });
    await sync();
    expect(ninja.state.payments).toEqual([{ company: "acme", invoice: "i9", amount: 9.91 }]);
    expect(rt.store.line("c1")).toMatchObject({ matched: "invoice" });
  });

  it("does the same for Globex's invoices, GX-RE-<year>-<counter>", async () => {
    start([{ ...credit("c1", "GX-RE-2027-0001"), tags: ["biz-globex"] }]);
    ninja.state.invoices.globex.push({ id: "m1", number: "GX-RE-2027-0001", status_id: "2", balance: 9.91 });
    await sync();
    expect(ninja.state.payments).toEqual([{ company: "globex", invoice: "m1", amount: 9.91 }]);
  });

  it("leaves it unmatched for a draft, another amount, two numbers, no number, a paid or a missing invoice", async () => {
    start([
      credit("c1", "AC-RE-2026-0001"),
      credit("c2", "AC-RE-2026-0002", 5),
      credit("c3", "AC-RE-2026-0001 und AC-RE-2026-0002"),
      credit("c4", "Danke!"),
      credit("c5", "AC-RE-2026-0005"),
      credit("c6", "AC-RE-2026-0404"),
    ]);
    ninja.state.invoices["acme"].push(
      { id: "i1", number: "AC-RE-2026-0001", status_id: "1", balance: 9.91 },
      { id: "i2", number: "AC-RE-2026-0002", status_id: "2", balance: 9.91 },
      { id: "i5", number: "AC-RE-2026-0005", status_id: "4", balance: 0 },
    );
    await sync();
    expect(ninja.state.matches).toEqual([]);
    expect(ninja.state.payments).toEqual([]);
    expect(ninja.state.transactions["acme"]).toHaveLength(6);
  });

  it("never matches a debit to an invoice, a line older than 60 days, or a number of the other company", async () => {
    start([
      { id: "d1", date: "2026-12-10", amount: 9.91, type: "debit", payee: "x", description: "AC-RE-2026-0009", tags: ["biz-acme"] },
      credit("o1", "AC-RE-2026-0009", 9.91, "2026-10-15"),
      { ...credit("m1", "AC-RE-2026-0009"), tags: ["biz-globex"] },
    ]);
    ninja.state.invoices["acme"].push({ id: "i9", number: "AC-RE-2026-0009", status_id: "2", balance: 9.91 });
    ninja.state.invoices.globex.push({ id: "m9", number: "AC-RE-2026-0009", status_id: "2", balance: 9.91 });
    await sync();
    expect(ninja.state.matches).toEqual([]);
  });
});

it("finds each invoice number once", () => {
  const p = loadConfig(TEST_ENV).companies.acme!.invoicePattern;
  expect(invoiceNumbers(p, "AC-RE-2026-0009, AC-RE-2026-0009")).toEqual(["AC-RE-2026-0009"]);
  expect(invoiceNumbers(null, "AC-RE-2026-0009")).toEqual([]);
});
