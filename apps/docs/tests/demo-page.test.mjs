import { test } from "node:test";
import assert from "node:assert/strict";
import { element, read, visibleText } from "./dist.mjs";

const html = read("index.html");
const demo = element(html, "aside");

test("the panel is on the page, and its code loads after the page", () => {
  assert.match(demo, /<aside[^>]* id="panel"[^>]* aria-label="GitHub watch, with made-up data"/);
  assert.ok(!/<script[^>]+src="[^"]*demo[^"]*"/.test(html), "demo code must not load with the page");
  assert.ok(!/rel="modulepreload"/.test(html), "nothing preloads the demo either");
});

test("the panel is readable before any script runs", () => {
  const text = visibleText(demo);
  for (const part of ["GitHub watch", "lumen-dev/lumen", "opened 3m ago", "@ana-k in editor", "@you everywhere",
    "8 more opened PRs on GitHub ↗", "GitHub budget: 4,987 / 5,000 left this hour"]) {
    assert.ok(text.includes(part), part);
  }
});

test("every button in the demo has a name", () => {
  const buttons = [...demo.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)];
  assert.ok(buttons.length > 10);
  for (const [, attrs, body] of buttons) {
    assert.ok(/aria-label="[^"]+"/.test(attrs) || /[A-Za-z0-9]/.test(visibleText(body)), attrs);
  }
});

test("it says that the data is made up, before any script runs", () => {
  assert.match(visibleText(demo), /Made-up data, sped up/);
});

test("the panel starts open, so it still shows when its code cannot load", () => {
  assert.doesNotMatch(/<aside[^>]*>/.exec(demo)[0], /closed|inert|hidden/);
});
