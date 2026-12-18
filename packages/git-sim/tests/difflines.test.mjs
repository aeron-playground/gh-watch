import { test } from "node:test";
import assert from "node:assert/strict";
import { act, counts, diffLines, hunkText, splitLines } from "./helpers/sim.mjs";
import { fresh, text, README } from "./helpers/seed.mjs";

const L = (n) => Array.from({ length: n }, (_, i) => `line ${i + 1}`);
const put = (lines, i, v) => lines.map((l, k) => (k === i - 1 ? v : l));
test("one changed line", () => assert.deepEqual(diffLines(L(5), put(L(5), 3, "x")), [{ a: 2, an: 1, b: 2, bn: 1 }]));
test("an added and a removed line", () => {
  assert.deepEqual(diffLines(["a", "c"], ["a", "b", "c"]), [{ a: 1, an: 0, b: 1, bn: 1 }]);
  assert.deepEqual(diffLines(["a", "b", "c"], ["a", "c"]), [{ a: 1, an: 1, b: 1, bn: 0 }]);
  assert.deepEqual(diffLines([], ["a"]), [{ a: 0, an: 0, b: 0, bn: 1 }]); assert.deepEqual(diffLines(["a"], ["a"]), []);
});
test("six unchanged lines between two changes share a hunk, seven do not", () => {
  const at = (i, j) => hunkText(L(20), put(put(L(20), i, "x"), j, "y")).filter((l) => l.startsWith("@@"));
  assert.deepEqual(at(2, 9), ["@@ -1,12 +1,12 @@"]);
  assert.deepEqual(at(2, 10), ["@@ -1,5 +1,5 @@", "@@ -7,7 +7,7 @@ line 6"]);
});
test("counts", () => {
  assert.deepEqual(counts("a\nb\n", "a\nc\nd\n"), { added: 2, removed: 1 });
  assert.deepEqual(counts(null, "a\n"), { added: 1, removed: 0 }); assert.deepEqual(counts("a\n", null), { added: 0, removed: 1 });
});
test("splitLines", () => { assert.deepEqual(splitLines(""), []); assert.deepEqual(splitLines("a\nb\n"), ["a", "b"]); });

test("a whole hunk, line by line", () => {
  assert.deepEqual(hunkText(["a", "b", "c"], ["a", "x", "c", "d"]), ["@@ -1,3 +1,4 @@", " a", "-b", "+x", " c", "+d"]);
  assert.deepEqual(hunkText([], ["a"]), ["@@ -0,0 +1 @@", "+a"]); assert.deepEqual(hunkText(["a", "b"], []), ["@@ -1,2 +0,0 @@", "-a", "-b"]);
  assert.deepEqual(hunkText(["a"], ["a"]), []); assert.deepEqual(hunkText([], []), []);
});

test("the same line many times is still a correct diff", () => {
  const a = ["x", "x", "x", "", "x", ""], b = ["", "x", "x", "y", "x", "x", ""];
  const out = []; let at = 0;
  for (const e of diffLines(a, b)) { out.push(...a.slice(at, e.a), ...b.slice(e.b, e.b + e.bn)); at = e.a + e.an; }
  assert.deepEqual([...out, ...a.slice(at)], b);
});

test("the edit note counts lines the way the diff does", () => {
  const w = fresh();
  assert.equal(text(act(w, { type: "edit", path: "README.md", text: README.replace("teh", "the").replace("# Lumne\n", "# Lumen\n\nA note.\n") })), "You edited README.md: 4 lines changed");
  assert.equal(text(act(w, { type: "edit", path: "README.md", text: README.split("\n").reverse().join("\n") })).endsWith("lines changed"), true);
});
