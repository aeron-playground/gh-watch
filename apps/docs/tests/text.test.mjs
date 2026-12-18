import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { finishRefresh, initialState, startRefresh } from "../src/demo/state.ts";
import {
  UNDO_LABEL, ageText, footerParts, itemAge, moreText, refreshLabel, removedText, rowName, waitSeconds,
} from "../src/demo/text.ts";

const T = Date.UTC(2026, 11, 18, 9, 0, 0);
const MIN = 60000;
const en = JSON.parse(readFileSync(new URL("../../omarchy/i18n/en.json", import.meta.url), "utf8"));

test("remove and undo use the plugin's words", () => {
  assert.equal(removedText("nimbus/cli"), "Removed nimbus/cli.");
  assert.equal(UNDO_LABEL, en["button.undo"]);
});

test("the refresh button counts down, like the plugin's", () => {
  const idle = initialState(T);
  assert.equal(refreshLabel(idle, T), "Refresh");
  const busy = startRefresh(idle, T).state;
  assert.equal(refreshLabel(busy, T), "Refreshing…");
  const done = finishRefresh(busy, null, T);
  assert.equal(refreshLabel(done, T), "Refresh in 60s");
  assert.equal(refreshLabel(done, T + 59001), "Refresh in 1s");
  assert.equal(waitSeconds(done, T + 60000), 0);
  assert.equal(refreshLabel(done, T + 60000), "Refresh");
});

test("the footer says budget, cost and wait, like the plugin's", () => {
  assert.deepEqual(footerParts(initialState(T), T), ["GitHub budget: 4,987 / 5,000 left this hour", "last refresh cost 5"]);
  const done = finishRefresh(startRefresh(initialState(T), T).state, null, T);
  assert.equal(footerParts(done, T + 17000)[2], "next refresh allowed in 43s");
});

test("rows are named like the plugin's", () => {
  assert.deepEqual(rowName("lumen-dev/lumen"), { name: "lumen-dev/lumen", sub: "", person: false });
  assert.deepEqual(rowName("@ana-k in quill/editor"), { name: "@ana-k", sub: "in editor", person: true });
  assert.deepEqual(rowName("@you"), { name: "@you", sub: "everywhere", person: true });
});

test("item lines say when it was opened or merged", () => {
  const item = { kind: "PR", n: 1, title: "x", who: "y", atMs: T - 3 * MIN, openedAtMs: T - 3 * MIN };
  assert.equal(itemAge(item, T), "opened 3m ago");
  assert.equal(itemAge({ ...item, kind: "MRG", openedAtMs: T - 300 * MIN }, T), "merged 3m ago · opened 5h ago");
  assert.deepEqual([ageText(T, T), ageText(T - 50 * 60 * MIN, T)], ["now", "2d ago"]);
});

test("the more lines pick one or many", () => {
  assert.deepEqual([moreText(0, 1), moreText(1, 5), moreText(2, 1)],
    ["1 more opened PR on GitHub ↗", "5 more merged PRs on GitHub ↗", "1 more issue on GitHub ↗"]);
});
