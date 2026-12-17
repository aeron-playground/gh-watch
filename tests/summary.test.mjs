import { test } from "node:test";
import assert from "node:assert/strict";
import { loadModel } from "./load-model.mjs";

const M = loadModel();
const NOW = 1797500000000;
const H = 3600000;
const D = 24 * H;
const plain = (x) => JSON.parse(JSON.stringify(x));

let serial = 0;
function item({ created, updated, merged = null, author = "a", url } = {}) {
  serial += 1;
  return {
    url: url || "https://github.com/o/r/pull/" + serial, repo: "o/r", number: serial, isPr: true, title: "t",
    author, createdMs: created, updatedMs: updated === undefined ? created : updated, mergedMs: merged,
  };
}

function ts(columns) {
  return { etag: "", pollMs: 60000, nextAllowedMs: 0, notFound: 0, status: "ok", error: "",
    columns: Object.assign({ opened: null, merged: null, issues: null }, columns) };
}

const col = (total, items) => ({ total, items, searchedMs: NOW });

test("7d count comes from items when all of them were fetched", () => {
  const s = M.summarize(ts({ opened: col(2, [item({ created: NOW - H }), item({ created: NOW - 8 * D })]) }), "7d", NOW, NOW);
  assert.equal(s.opened.count, 1);
  assert.equal(s.opened.lowerBound, false);
});

test("7d count uses total when there are more than were fetched", () => {
  const items = Array.from({ length: 100 }, () => item({ created: NOW - H }));
  const s = M.summarize(ts({ opened: col(250, items) }), "7d", NOW, NOW);
  assert.equal(s.opened.count, 250);
  assert.equal(s.opened.lowerBound, false);
});

test("24h count is a lower bound when all fetched items are inside 24h", () => {
  const items = Array.from({ length: 100 }, () => item({ created: NOW - H }));
  const s = M.summarize(ts({ opened: col(250, items) }), "24h", NOW, NOW);
  assert.equal(s.opened.count, 100);
  assert.equal(s.opened.lowerBound, true);
});

test("24h count is exact when the oldest fetched item is older than 24h", () => {
  const items = [item({ created: NOW - H }), item({ created: NOW - 2 * D })];
  const s = M.summarize(ts({ opened: col(250, items) }), "24h", NOW, NOW);
  assert.equal(s.opened.count, 1);
  assert.equal(s.opened.lowerBound, false);
});

test("merged counts by merge time but bounds by update time", () => {
  const recentUpdateOldMerge = item({ created: NOW - 5 * D, updated: NOW - H, merged: NOW - 2 * D });
  const oldest = item({ created: NOW - 6 * D, updated: NOW - 3 * D, merged: NOW - 3 * D });
  const s = M.summarize(ts({ merged: col(250, [recentUpdateOldMerge, oldest]) }), "24h", NOW, NOW);
  assert.equal(s.merged.count, 0);
  assert.equal(s.merged.lowerBound, false);
});

test("new count follows the last Mark seen", () => {
  const items = [item({ created: NOW - H }), item({ created: NOW - 3 * H })];
  const s = M.summarize(ts({ issues: col(2, items) }), "7d", NOW - 2 * H, NOW);
  assert.equal(s.issues.newCount, 1);
  assert.equal(s.seenCapped, false);
});

test("Mark seen older than 7 days is capped at 7 days", () => {
  const items = [item({ created: NOW - H }), item({ created: NOW - 8 * D })];
  const s = M.summarize(ts({ issues: col(2, items) }), "7d", NOW - 10 * D, NOW);
  assert.equal(s.seenCapped, true);
  assert.equal(s.issues.newCount, 1);
});

test("authors are sorted by count then name", () => {
  const items = [item({ created: NOW - H, author: "b" }), item({ created: NOW - H, author: "a" }),
    item({ created: NOW - H, author: "c" }), item({ created: NOW - H, author: "c" })];
  const s = M.summarize(ts({ opened: col(4, items) }), "7d", NOW, NOW);
  assert.deepEqual(plain(s.opened.authors), [{ login: "c", count: 2 }, { login: "a", count: 1 }, { login: "b", count: 1 }]);
});

test("window items are newest first and last is the newest event", () => {
  const a = item({ created: NOW - 3 * H });
  const b = item({ created: NOW - H });
  const s = M.summarize(ts({ opened: col(2, [a, b]) }), "7d", NOW, NOW);
  assert.deepEqual(plain(s.opened.items.map((i) => i.number)), [b.number, a.number]);
  assert.equal(s.lastMs, NOW - H);
});

test("a column never searched is marked missing", () => {
  const s = M.summarize(ts({}), "7d", 0, NOW);
  assert.equal(s.opened.missing, true);
  assert.equal(s.opened.count, 0);
  assert.equal(s.lastMs, 0);
});

test("badge counts the same PR once across rows and columns", () => {
  const url = "https://github.com/basecamp/omarchy/pull/1";
  const pr = item({ created: NOW - H, merged: NOW - H, url });
  const state = { version: 1, lastSeenMs: NOW - 2 * H, pausedUntilMs: 0, backoffMs: 0, targets: {
    "basecamp/omarchy": ts({ opened: col(1, [pr]), merged: col(1, [pr]) }),
    "@dhh in basecamp/omarchy": ts({ merged: col(1, [pr]) }),
    "@removed": ts({ opened: col(1, [item({ created: NOW - H })]) }),
  } };
  const targets = [M.parseTarget("basecamp/omarchy").target, M.parseTarget("@dhh in basecamp/omarchy").target];
  assert.deepEqual(plain(M.badge(state, targets, state.lastSeenMs, NOW)), { count: 1, lowerBound: false });
});

test("badge is a lower bound when a new count is", () => {
  const items = Array.from({ length: 100 }, () => item({ created: NOW - H }));
  const state = { targets: { "o/r": ts({ opened: col(250, items) }) } };
  const b = M.badge(state, [M.parseTarget("o/r").target], NOW - 2 * H, NOW);
  assert.equal(b.count, 100);
  assert.equal(b.lowerBound, true);
});

test("ageParts picks a readable unit", () => {
  assert.equal(M.ageParts(NOW - 30000, NOW).unit, "now");
  assert.deepEqual(plain(M.ageParts(NOW - 4 * 60000, NOW)), { n: 4, unit: "m" });
  assert.deepEqual(plain(M.ageParts(NOW - 3 * H, NOW)), { n: 3, unit: "h" });
  assert.deepEqual(plain(M.ageParts(NOW - 3 * D, NOW)), { n: 3, unit: "d" });
});
