import { test } from "node:test";
import assert from "node:assert/strict";
import { loadModel } from "./load-model.mjs";

const M = loadModel();
const T = 1797500000000;
const plain = (x) => JSON.parse(JSON.stringify(x));
const resp = (status, headers = {}) => ({ ok: true, status, headers, body: null, bodyText: "" });

test("R1: only answers GitHub charges for count toward the cost", () => {
  for (const loggedIn of [true, false]) {
    assert.equal(M.requestCost({ type: "check" }, resp(200), loggedIn), 1);
    assert.equal(M.requestCost({ type: "search" }, resp(422), loggedIn), 1);
    assert.equal(M.requestCost({ type: "rate" }, resp(200), loggedIn), 0);
    assert.equal(M.requestCost({ type: "search" }, { ok: false, error: "no-response" }, loggedIn), 0);
  }
});

test("a 304 is free only with a login", () => {
  assert.equal(M.requestCost({ type: "check" }, resp(304), true), 0);
  assert.equal(M.requestCost({ type: "check" }, resp(304), false), 1);
});

test("R2: a reply with no requests left pauses until the reset", () => {
  const h = { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String((T + 90000) / 1000) };
  assert.equal(M.exhaustedPause(resp(200, h), T).pausedUntilMs, T + 90000);
  assert.equal(M.exhaustedPause(resp(200, { "x-ratelimit-remaining": "12" }), T), null);
});

test("R2: 304 headers report a fake count, so they never pause", () => {
  assert.equal(M.exhaustedPause(resp(304, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1" }), T), null);
  assert.equal(M.exhaustedPause({ ok: false, error: "no-response" }, T), null);
});

test("R3: queued jobs for removed targets are dropped, rate jobs kept", () => {
  const jobs = [{ type: "rate" }, { type: "check", key: "a/b" }, { type: "search", key: "gone/x" }, { type: "rate" }];
  assert.deepEqual(plain(M.liveJobs(jobs, ["a/b"]).map((j) => j.key || j.type)), ["rate", "a/b", "rate"]);
});

test("R4: overflow is reported per column with its lower bound", () => {
  const it = (n, t) => ({ url: "https://github.com/o/r/pull/" + n, number: n, createdMs: t, mergedMs: t });
  const summary = {
    opened: { count: 30, lowerBound: true, items: [it(1, 5), it(2, 4)], missing: false },
    merged: { count: 1, lowerBound: false, items: [it(3, 3)], missing: false },
    issues: { missing: true },
  };
  const out = M.expandedItems(summary, 2);
  assert.deepEqual(plain(out.moreByColumn), { opened: { count: 28, lowerBound: true }, merged: { count: 1, lowerBound: false } });
  assert.equal(out.more, 29);
  assert.equal(out.moreLowerBound, true);
});

test("R5: the search link start follows the chosen window", () => {
  assert.equal(M.windowSince("24h", T), new Date(T - 86400000).toISOString().replace(/\.\d{3}Z$/, "Z"));
  assert.equal(M.windowSince("7d", T), M.sinceIso(T));
});

test("R6: undo puts a removed target back in its old place", () => {
  assert.deepEqual(plain(M.restoreTarget(["a/b", "c/d"], "x/y", 1)), ["a/b", "x/y", "c/d"]);
  assert.deepEqual(plain(M.restoreTarget(["a/b"], "x/y", 9)), ["a/b", "x/y"]);
});

test("R6: undo never duplicates a target added again meanwhile", () => {
  assert.deepEqual(plain(M.restoreTarget(["X/Y"], "x/y", 0)), ["X/Y"]);
});
