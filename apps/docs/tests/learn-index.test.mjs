import { test } from "node:test";
import assert from "node:assert/strict";
import { GIT } from "@gh-watch/git-sim/start";
import "@gh-watch/git-sim/later";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { element, read, visibleText } from "./dist.mjs";

const html = read("learn/index.html"), main = visibleText(element(html, "main"));

for (const [i, lesson] of [FIRST, CONFLICTS].entries()) {
  test(`lesson ${i + 1} can be started, and shows its chapters`, () => {
    assert.match(element(html, "main"), new RegExp(`<a[^>]*href="/gh-watch/learn/${lesson.id}/"[^>]*>Start lesson ${i + 1}</a>`));
    assert.ok(main.includes(`Lesson ${i + 1}: ${lesson.title}`));
    assert.ok(main.includes(`${lesson.steps.length} short steps`));
    for (const c of lesson.chapters) assert.ok(main.includes(c), c);
  });
}

test("the playground can be opened, and nothing is soon any more", () => {
  assert.match(element(html, "main"), /<a[^>]*href="\/gh-watch\/learn\/playground\/"[^>]*>Open the playground<\/a>/);
  assert.doesNotMatch(main, /\bsoon\b/);
});

test("the git book can be opened from here", () => {
  assert.match(element(html, "main"), /<a[^>]*href="\/gh-watch\/learn\/git\/"[^>]*>Open the git book<\/a>/);
});

test("it is honest about the simulator", () => {
  assert.match(main, /simulator that runs in your browser, checked against real git/);
  assert.match(main, /not there yet/);
  for (const name of Object.keys(GIT)) assert.ok(main.includes(`git ${name}`), name);
  assert.ok(html.includes('href="/gh-watch/guide/contributing/"'));
});

test("the page has one h1, a title of its own and a description", () => {
  assert.equal(html.match(/<h1\b/g).length, 1);
  assert.match(html, /<title>[^<]*Learn git[^<]*<\/title>/);
  assert.match(html, /<meta name="description" content="[^"]{50,160}"/);
});
