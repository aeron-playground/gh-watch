// One refresh: which requests to send, and how each answer changes the state.
import { pollIntervalMs, validEtag } from "./http.ts";
import { MAX_ITEMS, STALE_MS, WINDOW_MS, clone, newTargetState, normalizeItems } from "./state.ts";
import { COLUMNS, checkPath, movedName, searchPath } from "./targets.ts";
import type { Budget, Column, HttpResponse, Job, Pause, Plan, State, Target, TargetState } from "./types.ts";

type Resp = HttpResponse | null | undefined;

// GitHub search dates take whole seconds, not milliseconds.
export function isoSeconds(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function sinceIso(nowMs: number): string {
  return isoSeconds(nowMs - WINDOW_MS);
}

export function windowSince(windowKey: string, nowMs: number): string {
  return isoSeconds(nowMs - (windowKey === "24h" ? 86400000 : WINDOW_MS));
}

export function staleColumns(ts: TargetState, nowMs: number): Column[] {
  const out: Column[] = [];
  for (let i = 0; i < COLUMNS.length; i++) {
    const c = ts.columns[COLUMNS[i]];
    if (!c || nowMs - c.searchedMs > STALE_MS) out.push(COLUMNS[i]);
  }
  return out;
}

export function searchJobs(target: Target, columns: readonly Column[], nowMs: number): Job[] {
  const since = sinceIso(nowMs);
  const jobs: Job[] = [];
  for (let i = 0; i < columns.length; i++) {
    jobs.push({ type: "search", key: target.key, column: columns[i], path: searchPath(target, columns[i], since) });
  }
  return jobs;
}

export function planRefresh(state: State, targets: Target[], force: boolean, nowMs: number): Plan {
  const out = clone(state);
  let jobs: Job[] = [];
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (!out.targets[t.key]) out.targets[t.key] = newTargetState();
    const ts = out.targets[t.key];
    if (ts.status === "stopped" || ts.status === "moved") continue;
    if (force) { jobs = jobs.concat(searchJobs(t, COLUMNS, nowMs)); continue; }
    if (ts.nextAllowedMs > nowMs) { jobs = jobs.concat(searchJobs(t, staleColumns(ts, nowMs), nowMs)); continue; }
    jobs.push({ type: "check", key: t.key, path: checkPath(t), etag: ts.etag });
  }
  return { state: out, jobs: jobs };
}

export function applyCheck(state: State, target: Target, resp: Resp, nowMs: number): Plan {
  if (!state.targets[target.key]) return { state: state, jobs: [] };
  const out = clone(state);
  const ts = out.targets[target.key];
  if (!resp || !resp.ok) {
    ts.status = "error";
    ts.error = resp && resp.error ? resp.error : "no-response";
    return { state: out, jobs: [] };
  }
  if (resp.status === 404) {
    ts.notFound += 1;
    ts.status = ts.notFound >= 3 ? "stopped" : "notFound";
    return { state: out, jobs: [] };
  }
  if (resp.status !== 200 && resp.status !== 304) {
    ts.status = "error";
    ts.error = String(resp.status);
    return { state: out, jobs: [] };
  }
  ts.notFound = 0;
  ts.status = "ok";
  ts.error = "";
  ts.pollMs = pollIntervalMs(resp.headers, ts.pollMs);
  ts.nextAllowedMs = nowMs + ts.pollMs;
  if (resp.status === 200) {
    const etag = resp.headers ? resp.headers["etag"] : "";
    ts.etag = validEtag(etag) ? etag : "";
    // The events feed follows renames but search does not, so a moved repo would only fail.
    const moved = target.kind === "user" ? "" : feedRepoName(resp.body);
    if (moved !== "" && moved.toLowerCase() !== (target.owner + "/" + target.repo).toLowerCase()) {
      ts.status = "moved";
      ts.movedTo = moved;
      return { state: out, jobs: [] };
    }
    return { state: out, jobs: searchJobs(target, COLUMNS, nowMs) };
  }
  const columns = staleColumns(ts, nowMs);
  // A person's own feed misses merges done by others, so merged is always re-checked.
  if (target.kind === "user" && columns.indexOf("merged") === -1) columns.push("merged");
  return { state: out, jobs: searchJobs(target, columns, nowMs) };
}

export function feedRepoName(body: unknown): string {
  return Array.isArray(body) && body.length > 0 && body[0] && body[0].repo ? movedName(body[0].repo.name) : "";
}

export function applySearch(state: State, target: Target, column: Column, resp: Resp, nowMs: number): State {
  if (!state.targets[target.key]) return state;
  const out = clone(state);
  const ts = out.targets[target.key];
  const body = (resp && resp.ok ? resp.body : null) as { total_count?: unknown; incomplete_results?: unknown } | null;
  if (!resp || !resp.ok || resp.status !== 200 || !body || typeof body.total_count !== "number") {
    ts.status = "error";
    ts.error = resp && resp.ok ? String(resp.status) : (resp && resp.error ? resp.error : "no-response");
    // Forget the etag so the next check returns 200 and searches again.
    ts.etag = "";
    return out;
  }
  ts.columns[column] = { total: body.total_count, items: normalizeItems(body, MAX_ITEMS), searchedMs: nowMs,
    incomplete: body.incomplete_results === true };
  return out;
}

export function markUpdated(state: State, nowMs: number): State {
  const out = clone(state);
  out.updatedMs = nowMs;
  return out;
}

// Searches that never ran leave old numbers, so their targets must search on the next refresh.
export function dropSearches(state: State, jobs: Job[]): State {
  const out = clone(state);
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    if (job.type === "search" && out.targets[job.key]) out.targets[job.key].etag = "";
  }
  return out;
}

// Counts what GitHub charges: rate_limit calls are free, and a 304 is free only with a login.
export function requestCost(job: Job, resp: Resp, loggedIn: boolean): number {
  if (!resp || !resp.ok || job.type === "rate" || (loggedIn && resp.status === 304)) return 0;
  return 1;
}

// A good answer that used the last request: wait for the reset, not for a 403.
export function exhaustedPause(resp: Resp, nowMs: number): Pause | null {
  if (!resp || !resp.ok || resp.status < 200 || resp.status > 299) return null;
  const h = resp.headers || {};
  const reset = parseInt(h["x-ratelimit-reset"], 10);
  if (h["x-ratelimit-remaining"] !== "0" || isNaN(reset)) return null;
  return { pausedUntilMs: reset * 1000 > nowMs ? reset * 1000 : nowMs + 60000, backoffMs: 0 };
}

export function liveJobs(jobs: Job[], keys: string[]): Job[] {
  return jobs.filter(function(j) { return j.type === "rate" || keys.indexOf(j.key) !== -1; });
}

export function isAuthFailure(resp: Resp): boolean {
  return !!(resp && resp.ok && resp.status === 401);
}

// Refills the local search count when GitHub's minute window has passed; else says how long to wait.
export function searchBudgetGate(budget: Budget | null | undefined, nowMs: number):
  { budget: Budget | null | undefined; pauseUntilMs: number } {
  if (!budget || !budget.search) return { budget: budget, pauseUntilMs: 0 };
  const b = clone(budget);
  const search = b.search as NonNullable<Budget["search"]>;
  if (nowMs >= search.resetMs) {
    search.remaining = search.limit;
    search.resetMs = nowMs + 60000;
  }
  return { budget: b, pauseUntilMs: search.remaining < 3 ? search.resetMs : 0 };
}

export function applyPause(state: State, pause: Pause): State {
  const out = clone(state);
  out.pausedUntilMs = pause.pausedUntilMs;
  out.backoffMs = pause.backoffMs;
  return out;
}

export function clearPause(state: State): State {
  const out = clone(state);
  out.pausedUntilMs = 0;
  out.backoffMs = 0;
  return out;
}
