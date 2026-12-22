// Reads the built lesson page: what a visitor sees before any script runs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { element, read, visibleText } from "./dist.mjs";
import { pageWeight, scriptsOf } from "../scripts/budget.mjs";

const PAGE = "learn/first-contribution/index.html";
const html = read(PAGE), text = visibleText(html);
const HONEST = "a git simulator that runs in your browser, checked against real git";

test("step 1 is on the page without a script", () => {
  assert.equal([...html.matchAll(/<h1\b/g)].length, 1);
  assert.equal(visibleText(element(html, "h1")), "Fork the project");
  assert.match(text, /You found a typo in lumen-dev\/lumen/);
  assert.match(text, /gh repo fork lumen-dev\/lumen/);
  assert.match(text, /Step 1 of 21/);
});

test("the original's three commits are drawn, and the other places are empty", () => {
  for (const subject of ["Start the project", "Add the router", "Write the setup guide"]) assert.ok(html.includes(`: ${subject}"`), subject);
  assert.match(text, /Your fork goes here/);
  assert.match(text, /Nothing cloned yet/);
});

test("it says what it is, and never claims to be real git", () => {
  assert.ok(text.toLowerCase().includes(HONEST));
  assert.doesNotMatch(text.toLowerCase().replaceAll(HONEST, ""), /real git/);
});

test("it tells a visitor without scripts what to do", () => {
  assert.match(element(html, "noscript"), /needs JavaScript/);
});

test("the playground is not here yet, and says so", () => {
  assert.match(html, /<button[^>]*disabled[^>]*>Playground\s*<span[^>]*>soon<\/span>/);
});

test("the head has a title, a description and the page's own address", () => {
  const about = /<meta name="description" content="([^"]+)"/.exec(html)[1];
  assert.ok(about.length >= 50 && about.length <= 160, String(about.length));
  assert.match(html, /<title>Your first contribution[^<]*<\/title>/);
  assert.ok(html.includes('rel="canonical" href="https://aeron-playground.github.io/gh-watch/learn/first-contribution/"'));
});

test("the page's hooks for the app are there", () => {
  for (const hook of ['id="learn"', 'data-lesson="first-contribution"', 'class="cbody"', 'class="log"', 'id="in"', 'class="board"', 'id="original"', 'id="fork"', 'id="laptop"', 'data-a="undo"', 'data-a="over"']) assert.ok(html.includes(hook), hook);
});

test("the text and the styles stay inside their budget", () => {
  const w = pageWeight(fileURLToPath(new URL("../dist", import.meta.url)), PAGE);
  assert.ok(w.html < 16 * 1024, `html ${w.html}`);
  assert.ok(w.css < 14 * 1024, `css ${w.css}`);
});

/* Lesson 2 */

const second = read("learn/conflicts/index.html"), words = visibleText(second);

test("lesson 2 begins with the work that is already done", () => {
  assert.equal(visibleText(element(second, "h1")), "Open your pull request");
  assert.match(words, /Step 1 of 16/);
  assert.match(words, /gh pr create --fill/);
  assert.ok(second.includes(': Say how to start fast"'));
  assert.equal(visibleText(element(second, "label")), "~/lumen (quick-start) $");
  assert.match(words, /It starts in half a second\./);
  assert.match(second, /<title>Fix a conflict[^<]*<\/title>/);
  const about = /<meta name="description" content="([^"]+)"/.exec(second)[1];
  assert.ok(about.length >= 50 && about.length <= 160, String(about.length));
  assert.ok(second.includes('data-lesson="conflicts"') && second.includes('rel="canonical" href="https://aeron-playground.github.io/gh-watch/learn/conflicts/"'));
  assert.ok(words.toLowerCase().includes(HONEST));
  assert.doesNotMatch(words.toLowerCase().replaceAll(HONEST, ""), /real git/);
});

test("a lesson's page never loads the other lesson", () => {
  const dist = fileURLToPath(new URL("../dist", import.meta.url)), code = (page) => scriptsOf(dist, page).map((f) => read(f)).join("\n");
  const one = code(PAGE), two = code("learn/conflicts/index.html");
  assert.deepEqual([one.includes("You found a typo in"), one.includes("Jonas was faster")], [true, false]);
  assert.deepEqual([two.includes("You found a typo in"), two.includes("Jonas was faster")], [false, true]);
});
