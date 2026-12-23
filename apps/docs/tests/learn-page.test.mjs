// Reads the built lesson page: what a visitor sees before any script runs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { element, read, visibleText } from "./dist.mjs";
import { pageWeight, scriptsOf } from "../scripts/budget.mjs";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { SCENES } from "../src/learn/scenes.ts";

const LESSONS = [FIRST, CONFLICTS].map((l) => l.id);
const PAGE = "learn/first-contribution/index.html", play = read("learn/playground/index.html");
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
  for (const subject of ["Start the project", "Add the router", "Write the setup guide"]) assert.ok(html.includes(`: ${subject}, in the original project"`), subject);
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

test("each lesson has a switch to the playground, and back", () => {
  const guided = '<b class="long">Guided lesson</b><b class="brief">Lesson</b>'; // the short word is for small screens
  for (const id of LESSONS) {
    const nav = element(read(`learn/${id}/index.html`), "nav");
    assert.ok(nav.includes(`<span aria-current="page">${guided}</span>`), id);
    assert.ok(nav.includes(`href="/gh-watch/learn/playground/?from=${id}"`), id);
  }
  assert.ok(element(play, "nav").includes(`<a href="/gh-watch/learn/">${guided}</a><span aria-current="page">Playground</span>`));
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
  assert.ok(second.includes(': Say how to start fast, on your laptop"'));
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

/* The playground */

const card = visibleText(play);

test("the playground's card is on the page without a script", () => {
  assert.equal([...play.matchAll(/<h1\b/g)].length, 1);
  assert.equal(visibleText(element(play, "h1")), "Try anything");
  for (const s of SCENES) assert.ok(play.includes(`data-scene="${s.scene}"`) && card.includes(s.title), s.scene);
  for (const d of ["push", "same-line", "comment", "ask", "merge", "squash", "rebase", "close"]) assert.ok(play.includes(`data-deed="${d}"`), d);
  assert.match(play, /<button[^>]*data-scene="yours"[^>]*hidden/); // only for a visitor who comes from a lesson
});

test("the playground says what it is, and has nothing of a lesson", () => {
  assert.ok(card.toLowerCase().includes(HONEST));
  assert.doesNotMatch(card.toLowerCase().replaceAll(HONEST, ""), /real git/);
  assert.doesNotMatch(play, /data-a="show"|data-ch=|<dialog|Step 1/);
  assert.match(element(play, "noscript"), /needs JavaScript/);
  assert.match(play, /<title>Git playground[^<]*<\/title>/);
  assert.match(play, /<meta name="description" content="[^"]{50,160}"/);
  assert.ok(play.includes('rel="canonical" href="https://aeron-playground.github.io/gh-watch/learn/playground/"'));
});

test("no lesson page loads the playground, and the playground loads no lesson", () => {
  const root = fileURLToPath(new URL("../dist", import.meta.url)), files = (id) => scriptsOf(root, `learn/${id}/index.html`);
  const own = files("playground").filter((f) => !files(LESSONS[0]).includes(f));
  assert.ok(own.some((f) => f.includes("playground.")), String(own));
  for (const id of LESSONS) {
    assert.ok(!files(id).some((f) => f.includes("playground")), id);
    assert.ok(!files("playground").some((f) => f.includes(id)), id);
  }
});

test("the playground knows every lesson that leads to it", () => {
  const code = scriptsOf(fileURLToPath(new URL("../dist", import.meta.url)), "learn/playground/index.html").map((f) => read(f)).join("");
  for (const id of LESSONS) assert.ok(code.includes(`"${id}"`) || code.includes("`" + id + "`"), id);
});
