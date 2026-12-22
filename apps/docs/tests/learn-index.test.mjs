import { test } from "node:test";
import assert from "node:assert/strict";
import { GIT } from "@gh-watch/git-sim/start";
import "@gh-watch/git-sim/later";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { element, read, visibleText } from "./dist.mjs";

const html = read("learn/index.html"), main = visibleText(element(html, "main"));

test("lesson 1 can be started, and shows its chapters", () => {
  assert.ok(element(html, "main").includes('href="/gh-watch/learn/first-contribution/"'));
  assert.ok(main.includes(FIRST.title));
  assert.ok(main.includes(`${FIRST.steps.length} short steps`));
  for (const c of FIRST.chapters) assert.ok(main.includes(c), c);
});

test("lesson 2 and the playground are not ready, and say so", () => {
  assert.equal(main.match(/\bsoon\b/g).length, 2);
  assert.doesNotMatch(html, /href="[^"]*learn\/(conflicts|playground)/);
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
