import { test } from "node:test";
import assert from "node:assert/strict";
import { loadModel } from "./load-model.mjs";

const M = loadModel();
const T = 1797500000000;
const HOUR = 3600000;
const plain = (x) => JSON.parse(JSON.stringify(x));
const target = (text) => M.parseTarget(text).target;
const repo = target("basecamp/omarchy");
const user = target("@torvalds");
const resp = (status, headers = {}, body = null) => ({ ok: true, status, headers, body, bodyText: body ? JSON.stringify(body) : "" });
const searchBody = { total_count: 0, items: [] };

// A state where every column of the target was searched at `searchedMs`.
function searched(t, searchedMs) {
  let s = M.planRefresh(M.emptyState(), [t], false, T).state;
  for (const c of ["opened", "merged", "issues"]) s = M.applySearch(s, t, c, resp(200, {}, searchBody), searchedMs);
  return s;
}

// Calls fn and fails if it changed the state it was given.
function pure(state, fn) {
  const before = JSON.stringify(state);
  const out = fn(state);
  assert.equal(JSON.stringify(state), before, "reducer mutated its input");
  return out;
}

test("corrupt state file loads as empty", () => {
  assert.deepEqual(plain(M.parseState("{not json", T)), plain(M.emptyState()));
  assert.deepEqual(plain(M.parseState("", T)), plain(M.emptyState()));
});

test("a future pause survives a broken state file", () => {
  const s = M.parseState(JSON.stringify({ version: 1, pausedUntilMs: T + 5000, targets: "x" }), T);
  assert.equal(s.pausedUntilMs, T + 5000);
  assert.deepEqual(plain(s.targets), {});
  const old = M.parseState(JSON.stringify({ version: 99, pausedUntilMs: T + 5000, backoffMs: 60000 }), T);
  assert.equal(old.pausedUntilMs, T + 5000);
  assert.equal(old.backoffMs, 60000);
});

test("a past pause is dropped on load", () => {
  assert.equal(M.parseState(JSON.stringify({ version: 1, pausedUntilMs: T - 1, targets: {} }), T).pausedUntilMs, 0);
});

test("state round-trips through serialize and parse", () => {
  const s = searched(repo, T);
  assert.deepEqual(plain(M.parseState(M.serializeState(s), T)), plain(s));
});

test("parseState drops targets with bad keys and caps items", () => {
  const s = plain(searched(repo, T));
  s.targets["not a key!"] = s.targets["basecamp/omarchy"];
  s.targets["basecamp/omarchy"].columns.opened.items = Array.from({ length: 150 }, () => ({}));
  const loaded = M.parseState(JSON.stringify(s), T);
  assert.deepEqual(Object.keys(loaded.targets), ["basecamp/omarchy"]);
  assert.ok(loaded.targets["basecamp/omarchy"].columns.opened.items.length <= 100);
});

test("a normal refresh plans one check per target", () => {
  const { jobs, state } = pure(M.emptyState(), (s) => M.planRefresh(s, [repo, user], false, T));
  assert.deepEqual(plain(jobs.map((j) => j.type)), ["check", "check"]);
  assert.equal(jobs[0].path, "/repos/basecamp/omarchy/events?per_page=1");
  assert.ok(state.targets["@torvalds"]);
});

test("a forced refresh plans three searches per target and no checks", () => {
  const { jobs } = M.planRefresh(M.emptyState(), [repo, user], true, T);
  assert.equal(jobs.length, 6);
  assert.ok(jobs.every((j) => j.type === "search"));
  assert.match(jobs[0].path, /created%3A%3E%3D2026-12-\d\dT\d\d%3A\d\d%3A\d\dZ/);
});

test("a 200 check stores the etag and queues all searches", () => {
  const s = M.planRefresh(M.emptyState(), [repo], false, T).state;
  const out = pure(s, (st) => M.applyCheck(st, repo, resp(200, { etag: 'W/"abc"', "x-poll-interval": "60" }), T));
  assert.equal(out.jobs.length, 3);
  assert.equal(out.state.targets["basecamp/omarchy"].etag, 'W/"abc"');
  assert.equal(out.state.targets["basecamp/omarchy"].nextAllowedMs, T + 60000);
});

test("a bad etag is not stored", () => {
  const s = M.planRefresh(M.emptyState(), [repo], false, T).state;
  const out = M.applyCheck(s, repo, resp(200, { etag: '"a"\r\nX: y' }), T);
  assert.equal(out.state.targets["basecamp/omarchy"].etag, "");
});

test("the next check sends the stored etag", () => {
  let s = M.planRefresh(M.emptyState(), [repo], false, T).state;
  s = M.applyCheck(s, repo, resp(200, { etag: 'W/"abc"' }), T).state;
  const { jobs } = M.planRefresh(s, [repo], false, T + 61000);
  assert.equal(jobs[0].etag, 'W/"abc"');
});

test("a 304 on fresh columns queues nothing for a repo", () => {
  const out = M.applyCheck(searched(repo, T), repo, resp(304), T + 60000);
  assert.equal(out.jobs.length, 0);
});

test("a 304 for a person everywhere still checks merged", () => {
  const out = M.applyCheck(searched(user, T), user, resp(304), T + 60000);
  assert.deepEqual(plain(out.jobs.map((j) => j.column)), ["merged"]);
});

test("a 304 on columns older than an hour searches again", () => {
  const out = M.applyCheck(searched(repo, T), repo, resp(304), T + HOUR + 60000);
  assert.equal(out.jobs.length, 3);
});

test("a target still in its poll interval skips the check but searches if stale", () => {
  let s = searched(repo, T - 2 * HOUR);
  s = M.applyCheck(s, repo, resp(304, { "x-poll-interval": "60" }), T).state;
  const checked = M.applyCheck(searched(repo, T), repo, resp(304, { "x-poll-interval": "60" }), T).state;
  const fresh = M.planRefresh(checked, [repo], false, T + 1000);
  assert.equal(fresh.jobs.length, 0);
  const stale = M.planRefresh(s, [repo], false, T + 1000);
  assert.deepEqual(plain(stale.jobs.map((j) => j.type)), ["search", "search", "search"]);
});

test("three 404s stop a target and later refreshes skip it", () => {
  let s = M.planRefresh(M.emptyState(), [repo], false, T).state;
  for (let i = 0; i < 2; i++) s = M.applyCheck(s, repo, resp(404), T).state;
  assert.equal(s.targets["basecamp/omarchy"].status, "notFound");
  s = M.applyCheck(s, repo, resp(404), T).state;
  assert.equal(s.targets["basecamp/omarchy"].status, "stopped");
  assert.equal(M.planRefresh(s, [repo], false, T + HOUR).jobs.length, 0);
});

test("no response marks the row as an error without pausing", () => {
  const s = M.planRefresh(M.emptyState(), [repo], false, T).state;
  const out = M.applyCheck(s, repo, { ok: false, error: "no-response" }, T);
  assert.equal(out.jobs.length, 0);
  assert.equal(out.state.targets["basecamp/omarchy"].status, "error");
  assert.equal(out.state.targets["basecamp/omarchy"].error, "no-response");
  assert.equal(out.state.pausedUntilMs, 0);
});

test("responses for a removed target are ignored", () => {
  const s = M.pruneState(searched(repo, T), []);
  assert.deepEqual(plain(M.applyCheck(s, repo, resp(200, { etag: '"x"' }), T).state), plain(s));
  assert.equal(M.applyCheck(s, repo, resp(200), T).jobs.length, 0);
  assert.deepEqual(plain(M.applySearch(s, repo, "opened", resp(200, {}, searchBody), T)), plain(s));
});

test("a search stores total, items and time", () => {
  const s = M.planRefresh(M.emptyState(), [repo], false, T).state;
  const body = { total_count: 250, items: [{
    number: 5, title: "t", user: { login: "a" }, repository_url: "https://api.github.com/repos/basecamp/omarchy",
    created_at: "2026-12-17T10:00:00Z", updated_at: "2026-12-17T10:00:00Z",
  }] };
  const out = pure(s, (st) => M.applySearch(st, repo, "opened", resp(200, {}, body), T));
  const col = out.targets["basecamp/omarchy"].columns.opened;
  assert.equal(col.total, 250);
  assert.equal(col.items.length, 1);
  assert.equal(col.searchedMs, T);
});

test("a failed search marks the row as an error", () => {
  const s = M.planRefresh(M.emptyState(), [repo], false, T).state;
  const out = M.applySearch(s, repo, "opened", resp(422, {}, { message: "Validation Failed" }), T);
  assert.equal(out.targets["basecamp/omarchy"].status, "error");
  assert.equal(out.targets["basecamp/omarchy"].columns.opened, null);
});

test("pruneState keeps only listed keys", () => {
  const s = M.planRefresh(M.emptyState(), [repo, user], false, T).state;
  assert.deepEqual(Object.keys(M.pruneState(s, ["@torvalds"]).targets), ["@torvalds"]);
});

test("markSeen, applyPause and clearPause set their fields", () => {
  const s = M.emptyState();
  assert.equal(pure(s, (st) => M.markSeen(st, T)).lastSeenMs, T);
  const paused = pure(s, (st) => M.applyPause(st, { pausedUntilMs: T + 60000, backoffMs: 60000 }));
  assert.equal(paused.pausedUntilMs, T + 60000);
  const cleared = M.clearPause(paused);
  assert.equal(cleared.pausedUntilMs, 0);
  assert.equal(cleared.backoffMs, 0);
});

test("a moved repo is reported and not searched", () => {
  const old = target("basecamp/omarchy");
  const s = M.planRefresh(M.emptyState(), [old], false, T).state;
  const out = M.applyCheck(s, old, resp(200, { etag: '"e"' }, [{ repo: { name: "omacom/omarchy" } }]), T);
  assert.equal(out.jobs.length, 0);
  assert.equal(out.state.targets["basecamp/omarchy"].status, "moved");
  assert.equal(out.state.targets["basecamp/omarchy"].movedTo, "omacom/omarchy");
  assert.equal(M.planRefresh(out.state, [old], false, T + HOUR).jobs.length, 0);
  assert.equal(M.parseState(M.serializeState(out.state), T).targets["basecamp/omarchy"].movedTo, "omacom/omarchy");
});

test("same repo in other case is not a move", () => {
  const s = M.planRefresh(M.emptyState(), [repo], false, T).state;
  const out = M.applyCheck(s, repo, resp(200, {}, [{ repo: { name: "Basecamp/Omarchy" } }]), T);
  assert.equal(out.jobs.length, 3);
  assert.equal(out.state.targets["basecamp/omarchy"].status, "ok");
});

test("a person feed or a bad repo name never counts as a move", () => {
  const s = M.planRefresh(M.emptyState(), [user, repo], false, T).state;
  assert.equal(M.applyCheck(s, user, resp(200, {}, [{ repo: { name: "a/b" } }]), T).jobs.length, 3);
  assert.equal(M.applyCheck(s, repo, resp(200, {}, [{ repo: { name: "<x>/y z" } }]), T).jobs.length, 3);
});
