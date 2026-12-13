import { describe, expect, it } from "vitest";
import { de } from "./de.ts";
import { en } from "./en.ts";

/** The keys of a copy module, nested ones as `a.b`. */
const keys = (o: object, prefix = ""): string[] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === "object" && v !== null ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]));

describe("the copy modules", () => {
  it("German has every text of English, and no other", () => {
    expect(keys(de).sort()).toEqual(keys(en).sort());
  });

  it("names a line without its payee once it is gone from Securo", () => {
    expect(en.gone({ date: "2026-12-16", amount: 19.99, payee: null }, "Acme")).toMatch(/^The line of 2026-12-16 over €19.99 is booked/);
    expect(de.gone({ date: "2026-12-16", amount: 19.99, payee: null }, "Acme")).toMatch(/^Umsatz vom 2026-12-16 über 19,99 € ist/);
    expect(de.notEuro({ date: "2026-12-16", amount: 5, payee: "" }, "USD")).toMatch(/\(ohne Empfänger\)/);
  });
});
