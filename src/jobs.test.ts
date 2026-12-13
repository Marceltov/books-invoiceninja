import { beforeEach, describe, expect, it } from "vitest";
import { lastOk, runJob } from "./jobs.ts";
import { fakeFetch, type Call } from "./testing/fetch.ts";
import { testRuntime } from "./testing/runtime.ts";

let rt: ReturnType<typeof testRuntime>;
let calls: Call[];

beforeEach(() => {
  rt = testRuntime();
  const f = fakeFetch(() => new Response("ok"));
  rt.fetch = f.fetch;
  calls = f.calls;
});

describe("runJob", () => {
  it("waits without its settings, and that is no failure", async () => {
    let ran = false;
    expect(await runJob(rt, "router", false, async () => void (ran = true))).toBe(true);
    expect(ran).toBe(false);
    expect(lastOk(rt, "router")).toBe(null);
  });

  it("records the success and pushes what the run told, once per key, in one push", async () => {
    await runJob(rt, "router", true, async (run) => {
      expect(run.tell("mail:1", "Erste")).toBe(true);
      run.tell("mail:2", "Zweite");
      expect(run.tell("mail:1", "Erste")).toBe(false);
    });
    expect(lastOk(rt, "router")).toBe("2026-12-13T09:00:00.000Z");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: "https://ntfy.test/topic", body: "Erste\n\nZweite" });
    expect(calls[0]!.headers.title).toBe("E-Rechnungen");

    await runJob(rt, "router", true, async (run) => void run.tell("mail:1", "Erste"));
    expect(calls).toHaveLength(1);
  });

  it("pushes in English unless BOOKS_LANGUAGE says otherwise", async () => {
    rt = testRuntime({ BOOKS_LANGUAGE: "" });
    const f = fakeFetch(() => new Response("ok"));
    rt.fetch = f.fetch;
    await runJob(rt, "bank-sync", true, async (run) => void run.tell("line:1", "First"));
    expect(f.calls[0]!.headers.title).toBe("Bank lines");
  });

  it("fails without pushing, and pushes once after two hours of failures", async () => {
    const fail = async () => {
      throw new Error("invoiceninja answered 500");
    };
    expect(await runJob(rt, "bank-sync", true, fail)).toBe(false);
    rt.now("2026-12-13T10:59:00Z");
    await runJob(rt, "bank-sync", true, fail);
    expect(calls).toHaveLength(0);
    rt.now("2026-12-13T11:00:00Z");
    await runJob(rt, "bank-sync", true, fail);
    rt.now("2026-12-13T12:00:00Z");
    await runJob(rt, "bank-sync", true, fail);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.body).toMatch(/nicht durch: invoiceninja answered 500/);

    await runJob(rt, "bank-sync", true, async () => {});
    rt.now("2026-12-13T14:00:00Z");
    await runJob(rt, "bank-sync", true, fail);
    rt.now("2026-12-13T16:00:00Z");
    await runJob(rt, "bank-sync", true, fail);
    expect(calls).toHaveLength(2);
  });
});
