import { test } from "node:test";
import assert from "node:assert/strict";
import { loadModel } from "./load-model.mjs";

const M = loadModel();
const T = 1797500000000;
const H = 3600000;
const plain = (x) => JSON.parse(JSON.stringify(x));
const target = (text) => M.parseTarget(text).target;
const repo = target("basecamp/omarchy");
const resp = (status, headers = {}, body = null) => ({ ok: true, status, headers, body, bodyText: body ? JSON.stringify(body) : "" });
const searchBody = (total, extra = {}) => Object.assign({ total_count: total, items: [] }, extra);

function searched(t, at) {
  let s = M.planRefresh(M.emptyState(), [t], false, at).state;
  s = M.applyCheck(s, t, resp(200, { etag: '"e1"' }), at).state;
  for (const c of ["opened", "merged", "issues"]) s = M.applySearch(s, t, c, resp(200, {}, searchBody(1)), at);
  return s;
}

test("I1: a search budget past its reset is refilled, not paused", () => {
  const b = { core: { limit: 5000, remaining: 10, used: 0, resetMs: T + H }, search: { limit: 30, remaining: 2, used: 28, resetMs: T - 1000 } };
  const r = M.searchBudgetGate(b, T);
  assert.equal(r.pauseUntilMs, 0);
  assert.equal(r.budget.search.remaining, 30);
  assert.equal(r.budget.search.resetMs, T + 60000);
});

test("I1: a search budget nearly spent before its reset pauses until the reset", () => {
  const b = { core: { limit: 5000, remaining: 10, used: 0, resetMs: T + H }, search: { limit: 30, remaining: 2, used: 28, resetMs: T + 20000 } };
  assert.equal(M.searchBudgetGate(b, T).pauseUntilMs, T + 20000);
  assert.equal(M.searchBudgetGate(null, T).pauseUntilMs, 0);
});

test("I1: a reset time already in the past still pauses for a minute", () => {
  const p = M.nextPause(403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String((T - 5000) / 1000) }, "", 0, T);
  assert.equal(p.pausedUntilMs, T + 60000);
});

test("I2: a failed search clears the etag so the next check searches again", () => {
  let s = searched(repo, T);
  s = M.applyCheck(s, repo, resp(200, { etag: '"e2"' }), T + 70000).state;
  s = M.applySearch(s, repo, "opened", { ok: false, error: "no-response" }, T + 70000);
  assert.equal(s.targets["basecamp/omarchy"].etag, "");
  const next = M.planRefresh(s, [repo], false, T + 140000);
  assert.equal(next.jobs[0].etag, "");
});

test("I2: dropped searches clear the etag of their targets", () => {
  let s = searched(repo, T);
  const other = target("o/r");
  s = M.planRefresh(s, [repo, other], false, T).state;
  s.targets["o/r"].etag = '"keep"';
  const out = M.dropSearches(s, [{ type: "search", key: "basecamp/omarchy", column: "merged" }, { type: "check", key: "o/r" }]);
  assert.equal(out.targets["basecamp/omarchy"].etag, "");
  assert.equal(out.targets["o/r"].etag, '"keep"');
});

test("I3: a forced refresh skips moved and stopped targets", () => {
  let s = M.planRefresh(M.emptyState(), [repo, target("o/r")], false, T).state;
  s = M.applyCheck(s, repo, resp(200, {}, [{ repo: { name: "omacom/omarchy" } }]), T).state;
  for (let i = 0; i < 3; i++) s = M.applyCheck(s, target("o/r"), resp(404), T).state;
  assert.equal(M.planRefresh(s, [repo, target("o/r")], true, T).jobs.length, 0);
});

test("I4: the last refresh time is saved with the state", () => {
  const s = M.markUpdated(M.emptyState(), T);
  assert.equal(M.parseState(M.serializeState(s), T).updatedMs, T);
  assert.equal(M.emptyState().updatedMs, 0);
});

test("I5: incomplete search results make the count a lower bound", () => {
  let s = M.planRefresh(M.emptyState(), [repo], false, T).state;
  s = M.applySearch(s, repo, "opened", resp(200, {}, searchBody(250, { incomplete_results: true })), T);
  const sum = M.summarize(s.targets["basecamp/omarchy"], "7d", T, T);
  assert.equal(sum.opened.count, 250);
  assert.equal(sum.opened.lowerBound, true);
});

test("I6: a 401 is an auth failure", () => {
  assert.equal(M.isAuthFailure({ ok: true, status: 401 }), true);
  assert.equal(M.isAuthFailure({ ok: true, status: 403 }), false);
  assert.equal(M.isAuthFailure({ ok: false, error: "no-response" }), false);
});

test("Focus 1: bad items in a valid state file are dropped, not crashed on", () => {
  const s = plain(searched(repo, T));
  s.targets["basecamp/omarchy"].columns.opened = { total: 2, searchedMs: T, items: [null, { url: "https://evil.example" }, {
    url: "https://github.com/basecamp/omarchy/pull/1", repo: "basecamp/omarchy", number: 1, isPr: true, title: "t",
    author: "a", createdMs: T - 1000, updatedMs: T - 1000, mergedMs: null }] };
  const loaded = M.parseState(JSON.stringify(s), T);
  assert.equal(loaded.targets["basecamp/omarchy"].columns.opened.items.length, 1);
  assert.doesNotThrow(() => M.badge(loaded, [repo], 0, T));
  assert.doesNotThrow(() => M.summarize(loaded.targets["basecamp/omarchy"], "7d", 0, T));
});
