import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dist, read, visibleText } from "./dist.mjs";
import { filesIn } from "../scripts/html.mjs";

const html = read("index.html");
const demo = html.slice(html.indexOf('id="demo"'), html.indexOf("Made for people who contribute"));

test("the demo shell is on the page and its code loads lazily", () => {
  assert.match(html, /id="demo"[\s\S]*class="[^"]*scene/);
  assert.match(demo, /aria-label="GitHub watch"/);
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

const built = (pattern) => filesIn(fileURLToPath(dist("_astro")), ".js", ".css")
  .filter((f) => pattern.test(f)).map((f) => read("_astro/" + f)).join("\n");

test("the panel still shows when the demo's code cannot load", () => {
  assert.match(built(/^DesktopDemo.*\.js$/), /\.catch\(.*classList\.add\(["'`]ready["'`]\)/);
});

test("the demo says that its news is sped up", () => {
  assert.match(built(/^demo\..*\.js$/), /made-up data, sped up/);
});
