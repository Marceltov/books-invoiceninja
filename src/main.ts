// The process: reads the settings (a wrong one stops the start, naming it), opens books-invoiceninja.sqlite, runs each job on its own
// timer, never twice at once, and answers GET /health on PORT. SIGTERM stops the timers and closes the database.
import { createServer } from "node:http";
import { syncBank } from "./banksync.ts";
import { loadConfig, routerConfigured, syncConfigured } from "./config.ts";
import { EVERY_MS, runJob, type JobName } from "./jobs.ts";
import { log } from "./log.ts";
import { openMailbox } from "./mailbox.ts";
import { route } from "./router.ts";
import { openRuntime } from "./runtime.ts";
import { handle } from "./server.ts";

const config = loadConfig(process.env);
const rt = openRuntime(config);

/** The jobs; each returns whether it has what it needs, and its work. */
const JOBS: Record<JobName, { ready: () => boolean; work: Parameters<typeof runJob>[3] }> = {
  router: { ready: () => routerConfigured(config), work: (run) => route(rt, run, { openMailbox }) },
  "bank-sync": { ready: () => syncConfigured(config), work: (run) => syncBank(rt, run) },
};

/** Runs `job` now and every `ms`, never twice at once. */
function every(ms: number, job: () => Promise<unknown>): NodeJS.Timeout {
  let busy = false;
  const run = () => {
    if (busy) return;
    busy = true;
    void job()
      .catch((e: unknown) => log.error({ error: e instanceof Error ? e.message : "error" }, "a job failed outside its run"))
      .finally(() => (busy = false));
  };
  run();
  return setInterval(run, ms);
}

const timers = (Object.keys(JOBS) as JobName[]).map((name) => every(EVERY_MS[name], () => runJob(rt, name, JOBS[name].ready(), JOBS[name].work)));

const server = createServer((req, res) => {
  let path = "/";
  try {
    path = new URL(req.url ?? "/", "http://books-invoiceninja.invalid").pathname;
  } catch {
    // a broken request line answers 404
  }
  const a = handle(rt, req.method ?? "GET", path);
  res.writeHead(a.status, a.headers);
  res.end(req.method === "HEAD" ? undefined : a.body);
});
server.listen(config.port, () => log.info({ port: config.port }, "books-invoiceninja started"));

process.on("uncaughtException", (e) => log.error({ error: e.name }, "uncaught exception"));
process.on("SIGTERM", () => {
  timers.forEach(clearInterval);
  server.close(() => {
    rt.store.close();
    process.exit(0);
  });
  server.closeAllConnections();
});
