// The two jobs and how a run is watched (conventions: job monitoring). Each run logs exactly one result line, `<job>: ok` or
// `<job>: FAILED <reason>`, which the deployment's alerts read (failed: the last line; stale: no ok for too long). A job that is not
// configured logs `<job>: waiting` and is not a failure. What a run could not decide reaches the owner as one push per run, each thing once
// (notices). A job that fails for two hours pushes once, and again only after it was ok in between.
import { copyOf } from "./config.ts";
import { push } from "./push.ts";
import type { Runtime } from "./runtime.ts";

export type JobName = "router" | "bank-sync";

/** How often each job runs. */
export const EVERY_MS: Record<JobName, number> = { router: 15 * 60_000, "bank-sync": 60 * 60_000 };
const STUCK_AFTER_MS = 2 * 60 * 60_000;

/** What a run hands to the owner: `tell` records a notice under its key and returns false when that key was told before. */
export type Run = { tell: (key: string, text: string) => boolean };

/** The reason of a failure, without anything from an answer's body. */
const reason = (e: unknown) => (e instanceof Error ? e.message : "error").replace(/\s+/g, " ").slice(0, 200);

/**
 * Runs one job: `waiting` when it lacks its settings, else the work, then one result line. Returns whether it succeeded (true while
 * waiting). The notices of the run go out as one push at the end, whether it succeeded or not.
 */
export async function runJob(rt: Runtime, job: JobName, ready: boolean, work: (run: Run) => Promise<void>): Promise<boolean> {
  if (!ready) {
    rt.log.info({ job }, `${job}: waiting`);
    return true;
  }
  const told: string[] = [];
  const run: Run = {
    tell: (key, text) => {
      const fresh = rt.store.addNotice({ key, job, text, at: rt.clock().toISOString() });
      if (fresh) told.push(text);
      return fresh;
    },
  };
  let ok = true;
  try {
    await work(run);
    rt.store.transaction(() => {
      rt.store.setState(`${job}:last_ok`, rt.clock().toISOString());
      rt.store.deleteState(`${job}:failing_since`);
      rt.store.deleteState(`${job}:stuck_told`);
    });
    rt.log.info({ job }, `${job}: ok`);
  } catch (e) {
    ok = false;
    rt.log.error({ job, error: reason(e) }, `${job}: FAILED ${reason(e)}`);
    const since = rt.store.getState(`${job}:failing_since`);
    if (!since) rt.store.setState(`${job}:failing_since`, rt.clock().toISOString());
    else if (rt.clock().getTime() - Date.parse(since) >= STUCK_AFTER_MS && !rt.store.getState(`${job}:stuck_told`)) {
      rt.store.setState(`${job}:stuck_told`, "1");
      told.push(copyOf(rt.config).stuck(new Date(since), reason(e)));
    }
  }
  if (told.length > 0) await push(rt, { title: copyOf(rt.config).titles[job], message: told.join("\n\n") });
  return ok;
}

/** When the job last succeeded, for /health. */
export const lastOk = (rt: Runtime, job: JobName): string | null => rt.store.getState(`${job}:last_ok`) ?? null;
