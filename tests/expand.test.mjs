import { test } from "node:test";
import assert from "node:assert/strict";
import { loadModel } from "./load-model.mjs";

const M = loadModel();
const plain = (x) => JSON.parse(JSON.stringify(x));
const it = (n, created, merged = null) => ({ url: "https://github.com/o/r/pull/" + n, number: n, createdMs: created, mergedMs: merged });
const cell = (count, items) => ({ count, items, missing: false });

test("itemUrl only lets github.com links through", () => {
  assert.equal(M.itemUrl({ url: "https://github.com/o/r/pull/1" }), "https://github.com/o/r/pull/1");
  assert.equal(M.itemUrl({ url: "https://evil.example/x" }), "");
  assert.equal(M.itemUrl({ url: "javascript:alert(1)" }), "");
  assert.equal(M.itemUrl(null), "");
});

test("expanded list mixes columns newest first and tags each line", () => {
  const summary = {
    opened: cell(2, [it(1, 300), it(2, 100)]),
    merged: cell(1, [it(3, 50, 250)]),
    issues: cell(1, [it(4, 200)]),
  };
  const out = M.expandedItems(summary, 10);
  assert.deepEqual(plain(out.lines.map((l) => [l.column, l.item.number, l.timeMs])),
    [["opened", 1, 300], ["merged", 3, 250], ["issues", 4, 200], ["opened", 2, 100]]);
  assert.equal(out.more, 0);
});

test("expanded list stops at max and counts the rest", () => {
  const summary = { opened: cell(25, [it(1, 3), it(2, 2), it(3, 1)]), merged: cell(0, []), issues: { missing: true } };
  const out = M.expandedItems(summary, 2);
  assert.equal(out.lines.length, 2);
  assert.equal(out.more, 23);
});

test("expanded list is empty for a missing summary", () => {
  assert.deepEqual(plain(M.expandedItems(null, 10)), { lines: [], more: 0 });
});
