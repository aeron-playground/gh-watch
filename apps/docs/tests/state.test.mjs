import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addTarget as coreAdd } from "@gh-watch/core";
import { ERRORS, MAX, UNDO_MS, WAIT_MS } from "../src/demo/rules.ts";
import {
  addTarget, backgroundCheck, badgeCount, badgeText, colOf, finishRefresh, initialState, markSeen, moreItems,
  removeTarget, setWindow, startRefresh, toggleOpen, undoRemove,
} from "../src/demo/state.ts";

const T = Date.UTC(2026, 11, 18, 9, 0, 0);
const PR = { kind: "PR", title: "x", who: "ola-b" };
const keys = (s) => s.targets.map((t) => t.key);

// Adds n made-up repos, the way a visitor would.
function fill(s, n) {
  for (let i = 0; i < n; i++) s = addTarget(s, "o/r" + i, T).state;
  return s;
}

test("the demo's errors and limits are the plugin's own", () => {
  const en = JSON.parse(readFileSync(new URL("../../omarchy/i18n/en.json", import.meta.url), "utf8"));
  for (const code of ["empty", "format", "user", "repo", "duplicate", "limit"]) {
    assert.equal(ERRORS[code], en["add.error." + code]);
  }
  assert.deepEqual([WAIT_MS, UNDO_MS, MAX], [60000, 8000, 20]);
});

test("a bad target gets the format message and changes nothing", () => {
  const r = addTarget(initialState(T), "hello world", T);
  assert.equal(r.error, "Use owner/repo, @user or @user in owner/repo.");
  assert.equal(r.state.targets.length, 4);
});

test("the same repo in other casing is a duplicate", () => {
  assert.equal(addTarget(initialState(T), "Lumen-Dev/Lumen", T).error, "Already watching that.");
});

test("a pasted URL gets the same answer as the plugin", () => {
  const core = coreAdd(["lumen-dev/lumen"], "https://github.com/a/b");
  assert.equal(addTarget(initialState(T), "https://github.com/a/b", T).error, core.ok ? null : ERRORS[core.error]);
});

test("extra spaces are forgiven, like in the plugin", () => {
  const r = addTarget(initialState(T), "  @mira   in  lumen-dev/lumen ", T);
  assert.equal(r.error, null);
  assert.equal(r.state.targets[4].label, "@mira in lumen-dev/lumen");
});

test("the 21st target is refused", () => {
  const s = fill(initialState(T), 16);
  assert.equal(s.targets.length, 20);
  assert.equal(addTarget(s, "o/r99", T).error, "You can watch up to 20 targets.");
});

test("a new target has no numbers until the next refresh", () => {
  const a = addTarget(initialState(T), "@mira in lumen-dev/lumen", T).state;
  assert.equal(a.targets[4].checked, false);
  assert.deepEqual([a.budget, a.cost], [4987, 5]);
  const b = finishRefresh(startRefresh(a, T).state, null, T);
  assert.equal(b.targets[4].checked, true);
  assert.equal(b.targets[4].plus.join(), "0,0,0");
});

test("the same target always gets the same numbers", () => {
  const counts = () => addTarget(initialState(T), "o/r", T).state.targets[4].counts;
  assert.deepEqual(counts(), counts());
});

test("items under a person are by that person", () => {
  const a = addTarget(initialState(T), "@mira in lumen-dev/lumen", T).state;
  assert.deepEqual([...new Set(a.targets[4].items.map((i) => i.who))], ["mira"]);
  const b = backgroundCheck(initialState(T), { key: "@you", ...PR }, T);
  assert.equal(b.targets[3].items[0].who, "you");
});

test("undo puts a removed target back in its old place", () => {
  const s = removeTarget(initialState(T), "nimbus/cli", T);
  assert.deepEqual(keys(s), ["lumen-dev/lumen", "@ana-k in quill/editor", "@you"]);
  assert.equal(s.removed.index, 1);
  const back = undoRemove(s, T + 1000);
  assert.deepEqual(keys(back), keys(initialState(T)));
  assert.deepEqual(back.targets[1], initialState(T).targets[1]);
  assert.equal(back.removed, null);
});

test("undo does nothing after 8 seconds", () => {
  const s = removeTarget(initialState(T), "nimbus/cli", T);
  assert.equal(undoRemove(s, T + 8001).targets.length, 3);
});

test("undo never adds a duplicate", () => {
  const s = addTarget(removeTarget(initialState(T), "nimbus/cli", T), "nimbus/cli", T).state;
  assert.equal(keys(undoRemove(s, T + 10)).filter((k) => k === "nimbus/cli").length, 1);
});

test("undo never makes a 21st target", () => {
  const s = fill(removeTarget(initialState(T), "nimbus/cli", T), 17);
  assert.equal(undoRemove(s, T + 10).targets.length, 20);
});

test("a second refresh within the wait does not start", () => {
  const a = finishRefresh(startRefresh(initialState(T), T).state, null, T);
  assert.equal(startRefresh(a, T + 59999).started, false);
  assert.equal(startRefresh(a, T + 60000).started, true);
});

test("refresh does not start while one is running", () => {
  const first = startRefresh(initialState(T), T);
  assert.equal(first.started, true);
  assert.equal(startRefresh(first.state, T).started, false);
});

// Like the plugin: 1 check and 3 searches for a target with news, 1 search for a quiet @user, 0 for a quiet repo.
test("a quiet repo costs nothing, a quiet person costs one search", () => {
  const quiet = finishRefresh(startRefresh(initialState(T), T).state, null, T);
  assert.deepEqual([quiet.cost, quiet.budget, quiet.refreshing], [1, 4987, false]);
  const onlyRepos = removeTarget(initialState(T), "@you", T);
  assert.equal(finishRefresh(startRefresh(onlyRepos, T).state, null, T).cost, 0);
});

test("a target with news costs 4 and uses 1 of the hourly budget", () => {
  const running = startRefresh(initialState(T), T).state;
  const some = finishRefresh(running, { key: "lumen-dev/lumen", ...PR }, T);
  assert.deepEqual([some.cost, some.budget], [5, 4986]);
  assert.deepEqual([some.targets[0].items[0].n, some.targets[0].next], [2469, 2470]);
});

test("news for a target that was just removed changes nothing", () => {
  const running = removeTarget(startRefresh(initialState(T), T).state, "nimbus/cli", T);
  const done = finishRefresh(running, { key: "nimbus/cli", ...PR }, T);
  assert.deepEqual([done.cost, done.budget, done.targets.length], [1, 4987, 3]);
});

test("a new issue raises the issues column and its +N, not PR open", () => {
  const before = initialState(T);
  const a = backgroundCheck(before, { key: "nimbus/cli", kind: "ISS", title: "x", who: "ola-b" }, T);
  assert.deepEqual(a.targets[1].plus, [1, 0, 2]);
  assert.deepEqual(a.targets[1].counts["24h"], [7, 5, 10]);
  assert.deepEqual(a.targets[1].counts["7d"], [21, 16, 31]);
  assert.equal(a.waitUntilMs, before.waitUntilMs);
  assert.deepEqual([colOf("PR"), colOf("MRG"), colOf("ISS")], [0, 1, 2]);
});

test("a row shows at most 5 items and counts the rest per column", () => {
  const add = (s) => backgroundCheck(s, { key: "lumen-dev/lumen", ...PR }, T);
  const s = add(add(initialState(T)));
  assert.equal(s.targets[0].items.length, 5);
  assert.deepEqual(moreItems(s.targets[0], "24h"), [8, 6, 2]);
  assert.deepEqual(moreItems(s.targets[0], "7d"), [35, 27, 9]);
});

test("the starting rows show only what their counts allow", () => {
  for (const t of initialState(T).targets) {
    for (const n of moreItems(t, "24h")) assert.ok(n >= 0, t.label);
    for (const i of [0, 1, 2]) assert.ok(t.counts["7d"][i] >= t.counts["24h"][i], t.label);
  }
});

test("one person in a repo never has more than the whole repo", () => {
  const repo = initialState(T).targets[0];
  for (let i = 0; i < 200; i++) {
    const t = addTarget(initialState(T), `@user-${i} in lumen-dev/lumen`, T).state.targets[4];
    for (const win of ["24h", "7d"]) {
      for (const c of [0, 1, 2]) assert.ok(t.counts[win][c] <= repo.counts[win][c], `${t.label} ${win} ${c}`);
    }
  }
});

test("an added row never shows more items than it counts", () => {
  for (let i = 0; i < 200; i++) {
    const t = addTarget(initialState(T), (i % 2 ? "@user-" : "owner/repo-") + i, T).state.targets[4];
    for (const n of moreItems(t, "24h")) assert.ok(n >= 0, t.label);
  }
});

test("the budget refills like GitHub's does, so a tab left open never runs out", () => {
  let s = initialState(T);
  for (let i = 0; i < 5000; i++) {
    s = backgroundCheck(s, { key: "nimbus/cli", ...PR }, T);
    assert.ok(s.budget > 4000 && s.budget <= 5000);
  }
});

test("mark seen clears every +N and the badge", () => {
  assert.equal(badgeCount(initialState(T)), 5);
  const a = markSeen(initialState(T));
  assert.equal(badgeCount(a), 0);
  assert.equal(badgeText(0), "");
});

test("the badge caps at 99+", () => {
  assert.deepEqual([badgeText(5), badgeText(99), badgeText(100)], ["5", "99", "99+"]);
});

test("the window and the open row change without touching the old state", () => {
  const s = initialState(T);
  const before = structuredClone(s);
  assert.equal(setWindow(s, "7d").win, "7d");
  assert.equal(toggleOpen(s, "nimbus/cli").targets[1].open, true);
  backgroundCheck(s, { key: "nimbus/cli", ...PR }, T);
  removeTarget(s, "nimbus/cli", T);
  markSeen(s);
  assert.deepEqual(s, before);
});
