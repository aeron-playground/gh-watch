import { test } from "node:test";
import assert from "node:assert/strict";
import { badge, marks } from "../src/learn/html.ts";
import { toOpen } from "../src/learn/files.ts";

const lines = (before, now) => [...marks(before, now)];

test("marks gives the numbers of changed and added lines", () => {
  assert.deepEqual(lines("a\nb\nc\n", "a\nB\nc\n"), [1]);
  assert.deepEqual(lines("a\nb\n", "a\nx\ny\nb\n"), [1, 2]);
  assert.deepEqual(lines("a\n", "a\nlast line without an end"), [1]);
});
test("marks gives nothing for a removed line, or for a file that is the same", () => {
  assert.deepEqual(lines("a\nb\nc\n", "a\nc\n"), []);
  assert.deepEqual(lines("a\nb\n", "a\nb\n"), []);
});
test("marks gives every line of a new file", () => assert.deepEqual(lines(null, "a\nb\n"), [0, 1]));

const repo = (torn = []) => ({ op: torn.length ? { kind: "merge", paths: torn } : undefined });
for (const [xy, word] of [["  ", ""], [" M", "changed"], ["M ", "staged"], ["MM", "changed"], ["??", "new"], ["A ", "new"], ["AM", "new"], [" D", "deleted"], ["D ", "deleted"]]) {
  test(`the badge for "${xy}" is "${word}"`, () => assert.equal(badge(repo(), { path: "f", x: xy[0], y: xy[1] }), word));
}
test('the badge for "UU" is "conflict"', () => assert.equal(badge(repo(["f"]), { path: "f", x: "U", y: "U" }), "conflict"));

test("the file to open: the one to fix, then a new conflict, then the one that is open", () => {
  const edit = { path: "README.md", from: "teh", to: "the" }, was = { edit: undefined, torn: [] };
  assert.equal(toOpen("src/server.js", was, { edit: undefined, torn: [] }), "src/server.js");
  assert.equal(toOpen("src/server.js", was, { edit, torn: [] }), "README.md");
  assert.equal(toOpen("src/server.js", { edit, torn: [] }, { edit, torn: [] }), "src/server.js", "the learner may look around in that step");
  assert.equal(toOpen("README.md", was, { edit: undefined, torn: ["src/router.js"] }), "src/router.js");
  assert.equal(toOpen("README.md", { edit: undefined, torn: ["src/router.js"] }, { edit: undefined, torn: ["src/router.js"] }), "README.md");
});
