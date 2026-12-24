import { test } from "node:test";
import assert from "node:assert/strict";
import { loadModel } from "./load-model.mjs";

const M = loadModel();
const T = 1797500000000;
const repo = M.parseTarget("omacom/omarchy").target;
const user = M.parseTarget("@dhh").target;
const ok = (status, body = null, headers = {}) => ({ ok: true, status, headers, body, bodyText: body ? JSON.stringify(body) : "" });
const searchBody = { total_count: 0, incomplete_results: false, items: [] };
const rateBody = { resources: {
  core: { limit: 5000, remaining: 4999, used: 1, reset: T / 1000 + 3600 },
  search: { limit: 30, remaining: 30, used: 0, reset: T / 1000 + 60 }
} };
const run = (over) => Object.assign({ jobs: [], cost: 0, pollMs: 60000, budget: null, lastRequestMs: 0, lastSearchMs: 0, outcome: "" }, over);
const withTarget = (target, over) => {
  const state = M.emptyState();
  state.targets[target.key] = Object.assign(M.newTargetState(), over);
  return state;
};
const freshColumns = () => ({
  opened: { total: 0, items: [], searchedMs: T, incomplete: false },
  merged: { total: 0, items: [], searchedMs: T, incomplete: false },
  issues: { total: 0, items: [], searchedMs: T, incomplete: false }
});

test("an empty plan sends nothing", () => {
  assert.deepEqual(M.startRun(M.emptyState(), [], false, T).run.jobs, []);
  const checked = withTarget(repo, { nextAllowedMs: T + 60000, columns: freshColumns() });
  const started = M.startRun(checked, [repo], false, T);
  assert.deepEqual(started.run.jobs, []);
  const step = M.nextJob(started.run, [repo.key], true, T);
  assert.equal(step.job, null);
  assert.equal(step.waitMs, 0);
});

test("rate checks wrap the planned jobs", () => {
  const jobs = M.startRun(M.emptyState(), [repo], false, T).run.jobs;
  assert.deepEqual(jobs.map((j) => j.type), ["rate", "check", "rate"]);
  assert.equal(jobs[0].phase, "before");
  assert.equal(jobs[2].phase, "after");
});

test("searches found by a check go before the closing rate check", () => {
  let { state, run: r } = M.startRun(M.emptyState(), [repo], false, T);
  let step = M.nextJob(r, [repo.key], true, T);
  ({ state, run: r } = M.applyResponse(state, step.run, step.job, ok(200, rateBody), [repo], true, T));
  step = M.nextJob(r, [repo.key], true, T + 1000);
  assert.equal(step.job.type, "check");
  const events = ok(200, [{ repo: { name: "omacom/omarchy" } }], { etag: '"abc"' });
  ({ state, run: r } = M.applyResponse(state, step.run, step.job, events, [repo], true, T + 1000));
  assert.deepEqual(r.jobs.map((j) => j.column || j.type), ["opened", "merged", "issues", "rate"]);
  assert.equal(state.targets[repo.key].etag, '"abc"');
});

test("requests are spaced one second apart", () => {
  const r = run({ jobs: [{ type: "check", key: repo.key, path: "/x", etag: "" }], lastRequestMs: T });
  const early = M.nextJob(r, [repo.key], true, T + 200);
  assert.equal(early.job, null);
  assert.equal(early.waitMs, 800);
  const later = M.nextJob(r, [repo.key], true, T + 1000);
  assert.equal(later.job.type, "check");
  assert.equal(later.run.lastRequestMs, T + 1000);
  assert.deepEqual(later.run.jobs, []);
});

test("searches wait for the search gap", () => {
  const r = run({ jobs: M.searchJobs(repo, ["opened"], T), lastRequestMs: T, lastSearchMs: T });
  assert.equal(M.nextJob(r, [repo.key], true, T + 1000).waitMs, 1500);
  assert.equal(M.nextJob(r, [repo.key], false, T + 1000).waitMs, 6000);
  const go = M.nextJob(r, [repo.key], true, T + 2500);
  assert.equal(go.job.type, "search");
  assert.equal(go.run.lastSearchMs, T + 2500);
});

test("a low search budget waits for the reset", () => {
  const budget = { core: null, search: { limit: 30, remaining: 2, used: 28, resetMs: T + 30000 } };
  const r = run({ jobs: M.searchJobs(repo, ["opened"], T), budget });
  assert.equal(M.nextJob(r, [repo.key], true, T + 5000).waitMs, 25000);
});

test("jobs of removed targets are dropped", () => {
  const r = run({ jobs: [
    { type: "check", key: repo.key, path: "/a", etag: "" },
    { type: "check", key: user.key, path: "/b", etag: "" }
  ] });
  const step = M.nextJob(r, [user.key], true, T);
  assert.equal(step.job.key, user.key);
  assert.deepEqual(step.run.jobs, []);
});

test("a 401 stops the run and forgets queued searches", () => {
  const state = withTarget(repo, { etag: '"abc"' });
  const r = run({ jobs: M.searchJobs(repo, ["merged"], T).concat([{ type: "rate", phase: "after" }]) });
  const job = M.searchJobs(repo, ["opened"], T)[0];
  const out = M.applyResponse(state, r, job, ok(401), [repo], true, T);
  assert.equal(out.run.outcome, "auth-failed");
  assert.deepEqual(out.run.jobs, []);
  assert.equal(out.state.targets[repo.key].etag, "");
});

test("a rate-limit answer pauses the run", () => {
  const r = run({ jobs: [{ type: "rate", phase: "after" }] });
  const job = M.searchJobs(repo, ["opened"], T)[0];
  const out = M.applyResponse(withTarget(repo, {}), r, job, ok(403, null, { "retry-after": "120" }), [repo], true, T);
  assert.equal(out.run.outcome, "paused");
  assert.equal(out.state.pausedUntilMs, T + 120000);
  assert.deepEqual(out.run.jobs, []);
});

test("an answer that used the last request pauses the run", () => {
  const h = { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(T / 1000 + 90) };
  const job = M.searchJobs(repo, ["opened"], T)[0];
  const out = M.applyResponse(withTarget(repo, {}), run({ jobs: [{ type: "rate" }] }), job, ok(200, searchBody, h), [repo], true, T);
  assert.equal(out.run.outcome, "paused");
  assert.equal(out.state.pausedUntilMs, T + 90000);
  assert.equal(out.state.targets[repo.key].columns.opened.total, 0);
});

test("a rate check stores the budget", () => {
  const out = M.applyResponse(M.emptyState(), run({}), { type: "rate", phase: "before" }, ok(200, rateBody), [], true, T);
  assert.equal(out.run.budget.core.remaining, 4999);
  assert.equal(out.run.budget.search.limit, 30);
});

test("a search spends one from the budget", () => {
  const budget = { core: null, search: { limit: 30, remaining: 30, used: 0, resetMs: T + 60000 } };
  const job = M.searchJobs(repo, ["opened"], T)[0];
  const out = M.applyResponse(withTarget(repo, {}), run({ budget }), job, ok(200, searchBody), [repo], true, T);
  assert.equal(out.run.budget.search.remaining, 29);
  assert.equal(budget.search.remaining, 30);
});

test("a check keeps the longest poll interval of the run", () => {
  const job = { type: "check", key: repo.key, path: "/x", etag: '"abc"' };
  const out = M.applyResponse(withTarget(repo, { etag: '"abc"', columns: freshColumns() }), run({}), job,
    ok(304, null, { "x-poll-interval": "120" }), [repo], true, T);
  assert.equal(out.run.pollMs, 120000);
});

test("an answer for a removed target changes nothing", () => {
  const state = withTarget(repo, {});
  const job = M.searchJobs(repo, ["opened"], T)[0];
  const out = M.applyResponse(state, run({}), job, ok(200, searchBody), [], true, T);
  assert.deepEqual(out.state, state);
});

test("finishing a clean run marks it updated and clears the pause", () => {
  const state = Object.assign(M.emptyState(), { pausedUntilMs: 5, backoffMs: 60000 });
  const out = M.finishRun(state, run({ pollMs: 90000 }), T);
  assert.equal(out.state.updatedMs, T);
  assert.equal(out.state.pausedUntilMs, 0);
  assert.equal(out.state.backoffMs, 0);
  assert.equal(out.nextRefreshAtMs, T + 90000);
});

test("an aborted run keeps its pause", () => {
  const state = Object.assign(M.emptyState(), { pausedUntilMs: T + 120000 });
  const out = M.finishRun(state, run({ outcome: "paused" }), T);
  assert.equal(out.state.updatedMs, 0);
  assert.equal(out.state.pausedUntilMs, T + 120000);
  assert.equal(out.nextRefreshAtMs, T + 120000);
});

test("cost counts only charged requests", () => {
  const state = withTarget(repo, { columns: freshColumns() });
  const check = { type: "check", key: repo.key, path: "/x", etag: '"abc"' };
  let out = M.applyResponse(state, run({}), check, ok(304), [repo], true, T);
  assert.equal(out.run.cost, 0);
  out = M.applyResponse(out.state, out.run, M.searchJobs(repo, ["opened"], T)[0], ok(200, searchBody), [repo], true, T);
  assert.equal(out.run.cost, 1);
  out = M.applyResponse(out.state, out.run, { type: "rate" }, ok(200, rateBody), [repo], true, T);
  assert.equal(out.run.cost, 1);
});

test("token shape check", () => {
  assert.equal(M.validToken("ghp_" + "a".repeat(36)), true);
  assert.equal(M.validToken("github_pat_" + "A1_".repeat(27) + "x"), true);
  assert.equal(M.validToken("short"), false);
  assert.equal(M.validToken("ghp_" + "a".repeat(30) + " x"), false);
  assert.equal(M.validToken("ghp_" + "a".repeat(36) + "\n"), false);
  assert.equal(M.validToken("a".repeat(256)), false);
  assert.equal(M.validToken(null), false);
});

test("a failed opening rate check ends the run as offline", () => {
  const r = run({ jobs: [{ type: "check", key: repo.key, path: "/x", etag: "" }, { type: "rate", phase: "after" }] });
  const out = M.applyResponse(withTarget(repo, {}), r, { type: "rate", phase: "before" }, { ok: false, error: "network" }, [repo], true, T);
  assert.equal(out.run.outcome, "offline");
  assert.deepEqual(out.run.jobs, []);
  assert.equal(M.finishRun(out.state, out.run, T).state.updatedMs, 0);
  const late = M.applyResponse(M.emptyState(), run({}), { type: "rate", phase: "after" }, { ok: false, error: "timeout" }, [], true, T);
  assert.equal(late.run.outcome, "");
});
