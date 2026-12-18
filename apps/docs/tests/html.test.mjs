import { test } from "node:test";
import assert from "node:assert/strict";
import { gridHTML } from "../src/demo/html.ts";
import { addTarget, backgroundCheck, initialState, setWindow, toggleOpen } from "../src/demo/state.ts";
import { visibleText } from "./dist.mjs";

const T = Date.UTC(2026, 11, 18, 9, 0, 0);
const row = (html, key) => html.split('<div class="trow').find((r) => r.includes(`data-key="${key}"`));

test("titles are shown as plain text, never as HTML", () => {
  const s = backgroundCheck(initialState(T), { key: "lumen-dev/lumen", kind: "PR", title: "<img src=x onerror=alert(1)>", who: "ola-b" }, T);
  const html = gridHTML(s, T);
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;img src=x"));
});

test("an item reads as separate words", () => {
  const button = /<button class="item"[\s\S]*?<\/button>/.exec(gridHTML(initialState(T), T))[0];
  assert.equal(button.replace(/<[^>]+>/g, ""), "PR #2468 docs: add a quick start for new contributors @ana-k opened 3m ago");
});

test("a row that was never checked shows dashes and no items", () => {
  const s = toggleOpen(addTarget(initialState(T), "@mira in lumen-dev/lumen", T).state, "@mira in lumen-dev/lumen");
  const text = visibleText('<div class="trow' + row(gridHTML(s, T), "@mira in lumen-dev/lumen"));
  assert.match(text, /@mira in lumen .*– – – –/);
  assert.match(text, /Nothing in the last 24 hours\./);
  assert.doesNotMatch(text, /more opened/);
});

test("a closed row cannot be reached with the keyboard", () => {
  const html = gridHTML(initialState(T), T);
  assert.match(row(html, "nimbus/cli"), /class="items shut"[^>]* inert/);
  assert.doesNotMatch(row(html, "lumen-dev/lumen"), / inert/);
  assert.match(row(html, "nimbus/cli"), /aria-expanded="false"/);
  assert.match(row(html, "lumen-dev/lumen"), /aria-expanded="true"/);
});

test("the numbers follow the window", () => {
  const text = (s) => visibleText('<div class="trow' + row(gridHTML(s, T), "nimbus/cli"));
  assert.match(text(initialState(T)), /7 \+1 5 9 \+1 12m ago/);
  assert.match(text(setWindow(initialState(T), "7d")), /21 \+1 16 30 \+1 12m ago/);
});
