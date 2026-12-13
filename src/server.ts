// The service's HTTP: only GET /health, on the host's network, for Docker's healthcheck and a look by hand. It says whether the
// database answers, which jobs have their settings, and when each last succeeded; never a token, an amount or a name.
import { routerConfigured, syncConfigured } from "./config.ts";
import { lastOk } from "./jobs.ts";
import type { Runtime } from "./runtime.ts";

export type Answer = { status: number; headers: Record<string, string>; body: string };

export function handle(rt: Runtime, method: string, path: string): Answer {
  if ((method !== "GET" && method !== "HEAD") || path !== "/health") return { status: 404, headers: { "Content-Type": "text/plain" }, body: "not found\n" };
  const answers = rt.store.answers();
  const body = answers
    ? {
        status: "ok",
        configured: { router: routerConfigured(rt.config), "bank-sync": syncConfigured(rt.config) },
        lastOk: { router: lastOk(rt, "router"), "bank-sync": lastOk(rt, "bank-sync") },
      }
    : { status: "database unavailable" };
  return { status: answers ? 200 : 503, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(body) };
}
