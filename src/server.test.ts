import { expect, it } from "vitest";
import { handle } from "./server.ts";
import { testRuntime } from "./testing/runtime.ts";

it("answers /health with what is configured and when each job last succeeded", () => {
  const rt = testRuntime({ BOOKS_IMAP_PASSWORD: "" });
  rt.store.setState("bank-sync:last_ok", "2026-12-13T08:00:00.000Z");
  const a = handle(rt, "GET", "/health");
  expect(a.status).toBe(200);
  expect(JSON.parse(a.body)).toEqual({
    status: "ok",
    configured: { router: false, "bank-sync": true },
    lastOk: { router: null, "bank-sync": "2026-12-13T08:00:00.000Z" },
  });
  expect(handle(rt, "GET", "/").status).toBe(404);
  expect(handle(rt, "POST", "/health").status).toBe(404);
  rt.store.close();
  expect(handle(rt, "GET", "/health").status).toBe(503);
});
