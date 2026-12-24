// One refresh run: which request goes next, when it may go, and what each answer does.
import { nextPause, parseRateLimit } from "./http.ts";
import {
  applyCheck, applyPause, applySearch, clearPause, dropSearches, exhaustedPause, isAuthFailure, liveJobs, markUpdated,
  planRefresh, requestCost, searchBudgetGate
} from "./refresh.ts";
import { clone, pruneState } from "./state.ts";
import type { HttpResponse, Job, Run, RunOutcome, State, Target } from "./types.ts";

export const REQUEST_GAP_MS = 1000;

// Search allows 30 calls a minute with a login and 10 without.
export function searchGapMs(loggedIn: boolean): number {
  return loggedIn ? 2500 : 7000;
}

// A previous run passes on its timing and budget, so back-to-back runs keep the gaps.
export function startRun(state: State, targets: Target[], force: boolean, nowMs: number, prev?: Run | null):
  { state: State; run: Run } {
  const keys: string[] = [];
  for (let i = 0; i < targets.length; i++) keys.push(targets[i].key);
  const plan = planRefresh(pruneState(state, keys), targets, force, nowMs);
  // Nothing to check or search means no request at all, not even the free rate check.
  const jobs: Job[] = plan.jobs.length === 0 ? [] :
    ([{ type: "rate", phase: "before" }] as Job[]).concat(plan.jobs).concat([{ type: "rate", phase: "after" }]);
  return { state: plan.state, run: {
    jobs: jobs, cost: 0, pollMs: 60000, budget: prev ? clone(prev.budget) : null,
    lastRequestMs: prev ? prev.lastRequestMs : 0, lastSearchMs: prev ? prev.lastSearchMs : 0, outcome: ""
  } };
}

// The job to send now, or how long to wait first; no job and no wait means the run is over.
export function nextJob(run: Run, liveKeys: string[], loggedIn: boolean, nowMs: number):
  { run: Run; job: Job | null; waitMs: number } {
  const out = clone(run);
  out.jobs = liveJobs(out.jobs, liveKeys);
  if (out.outcome !== "" || out.jobs.length === 0) return { run: out, job: null, waitMs: 0 };
  const job = out.jobs[0];
  let wait = Math.max(0, out.lastRequestMs + REQUEST_GAP_MS - nowMs);
  if (job.type === "search") {
    const gate = searchBudgetGate(out.budget, nowMs);
    out.budget = gate.budget || null;
    wait = Math.max(wait, out.lastSearchMs + searchGapMs(loggedIn) - nowMs, gate.pauseUntilMs - nowMs);
  }
  if (wait > 0) return { run: out, job: null, waitMs: wait };
  out.jobs.shift();
  out.lastRequestMs = nowMs;
  if (job.type === "search") out.lastSearchMs = nowMs;
  return { run: out, job: job, waitMs: 0 };
}

export function applyResponse(state: State, run: Run, job: Job, resp: HttpResponse | null | undefined,
  targets: Target[], loggedIn: boolean, nowMs: number): { state: State; run: Run } {
  let s = state;
  const r = clone(run);
  r.cost += requestCost(job, resp, loggedIn);
  // Bad credentials: stop now rather than spend more requests on a login GitHub refused.
  if (isAuthFailure(resp)) return abortRun(s, r, "auth-failed");
  if (resp && resp.ok) {
    const pause = nextPause(resp.status, resp.headers, resp.bodyText, s.backoffMs, nowMs);
    if (pause) return abortRun(applyPause(s, pause), r, "paused");
  }
  if (job.type === "rate") {
    // The first request could not reach GitHub, so the rest would only fail too, one timeout each.
    if (job.phase === "before" && (!resp || !resp.ok)) return abortRun(s, r, "offline");
    const budget = resp && resp.ok && resp.status === 200 ? parseRateLimit(resp.body) : null;
    if (budget) r.budget = budget;
    return { state: s, run: r };
  }
  const target = findTarget(targets, job.key);
  if (!target) return { state: s, run: r };
  if (job.type === "check") {
    const checked = applyCheck(s, target, resp, nowMs);
    s = checked.state;
    const ts = s.targets[target.key];
    if (ts) r.pollMs = Math.max(r.pollMs, ts.pollMs);
    // New searches go before the closing rate check.
    const last = r.jobs.length > 0 ? r.jobs[r.jobs.length - 1] : null;
    const tail = last && last.type === "rate" ? r.jobs.splice(r.jobs.length - 1, 1) : [];
    r.jobs = r.jobs.concat(checked.jobs).concat(tail);
  } else {
    s = applySearch(s, target, job.column, resp, nowMs);
    if (r.budget && r.budget.search) r.budget.search.remaining = Math.max(0, r.budget.search.remaining - 1);
  }
  const spent = exhaustedPause(resp, nowMs);
  if (spent) return abortRun(applyPause(s, spent), r, "paused");
  return { state: s, run: r };
}

// Only a run that was not stopped counts as an update; a stopped one waits out its pause.
export function finishRun(state: State, run: Run, nowMs: number): { state: State; nextRefreshAtMs: number } {
  if (run.outcome !== "") return { state: state, nextRefreshAtMs: Math.max(nowMs, state.pausedUntilMs) };
  return { state: markUpdated(clearPause(state), nowMs), nextRefreshAtMs: nowMs + run.pollMs };
}

function abortRun(state: State, run: Run, outcome: RunOutcome): { state: State; run: Run } {
  const s = dropSearches(state, run.jobs);
  run.jobs = [];
  run.outcome = outcome;
  return { state: s, run: run };
}

function findTarget(targets: Target[], key: string): Target | null {
  for (let i = 0; i < targets.length; i++) if (targets[i].key === key) return targets[i];
  return null;
}
