// A whole refresh: the core picks each request and its timing, this loop sends it and waits.
import { applyResponse, finishRun, nextJob, startRun } from "@gh-watch/core";
import type { Run, State, Target } from "@gh-watch/core";
import { request } from "./request.ts";
import type { Transport } from "./request.ts";

export interface RefreshOptions {
  state: State;
  targets: Target[];
  force?: boolean;
  token: string;
  transport: Transport;
  previous?: Run | null;
  onProgress?: (done: number, left: number) => void;
}

export interface RefreshResult {
  state: State;
  run: Run;
  nextRefreshAtMs: number;
}

export async function refresh(opts: RefreshOptions): Promise<RefreshResult> {
  const t = opts.transport;
  const keys = opts.targets.map((x) => x.key);
  const loggedIn = opts.token !== "";
  let { state, run } = startRun(opts.state, opts.targets, opts.force === true, t.now(), opts.previous);
  let done = 0;
  while (true) {
    const step = nextJob(run, keys, loggedIn, t.now());
    run = step.run;
    if (step.job === null) {
      if (step.waitMs === 0) break;
      await t.sleep(step.waitMs);
      continue;
    }
    const resp = await request(step.job, opts.token, t);
    ({ state, run } = applyResponse(state, run, step.job, resp, opts.targets, loggedIn, t.now()));
    done += 1;
    if (opts.onProgress) opts.onProgress(done, run.jobs.length);
  }
  const fin = finishRun(state, run, t.now());
  return { state: fin.state, run: run, nextRefreshAtMs: fin.nextRefreshAtMs };
}
