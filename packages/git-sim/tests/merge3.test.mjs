import { test } from "node:test";
import assert from "node:assert/strict";
import { conflictBlocks, merge3, pickSide } from "./helpers/sim.mjs";

const L = (n) => Array.from({ length: n }, (_, i) => `line ${i + 1}`);
const put = (lines, edits) => lines.map((l, i) => edits[i + 1] ?? l);
const run = (o, t) => merge3(L(20), put(L(20), o), put(L(20), t), "HEAD", "fix");
test("changes far apart both land", () => { const m = run({ 3: "ours" }, { 12: "theirs" }); assert.equal(m.conflicts, 0); assert.deepEqual(m.lines, put(L(20), { 3: "ours", 12: "theirs" })); });
test("the same change on both sides is taken once", () => assert.deepEqual(run({ 3: "same" }, { 3: "same" }), { lines: put(L(20), { 3: "same" }), conflicts: 0 }));
test("lines that touch are one conflict with both lines in both halves", () => {
  const m = run({ 3: "line 3 main" }, { 4: "line 4 feat" }); assert.equal(m.conflicts, 1);
  assert.deepEqual(m.lines.slice(2, 9), ["<<<<<<< HEAD", "line 3 main", "line 4", "=======", "line 3", "line 4 feat", ">>>>>>> fix"]);
});
test("conflicts three lines apart join, four lines apart do not", () => {
  const m = run({ 3: "a", 7: "b", 14: "c", 19: "d" }, { 3: "A", 7: "B", 14: "C", 19: "D" }); assert.equal(m.conflicts, 3);
  assert.deepEqual(m.lines.slice(2, 15), ["<<<<<<< HEAD", "a", "line 4", "line 5", "line 6", "b", "=======", "A", "line 4", "line 5", "line 6", "B", ">>>>>>> fix"]);
});
test("pickSide", () => {
  const text = run({ 3: "ours" }, { 3: "theirs" }).lines.join("\n") + "\n"; const line3 = (s) => pickSide(text, s).split("\n").slice(2, 4);
  assert.deepEqual(line3("ours"), ["ours", "line 4"]); assert.deepEqual(line3("theirs"), ["theirs", "line 4"]); assert.deepEqual(line3("both"), ["ours", "theirs"]);
  assert.equal(pickSide("no markers\n", "ours"), "no markers\n");
});
test("pickSide leaves a half-written block alone and handles two blocks", () => {
  const two = "a\n<<<<<<< HEAD\no1\n=======\nt1\n>>>>>>> fix\nb\n<<<<<<< HEAD\n=======\nt2\n>>>>>>> fix\nc\n";
  assert.equal(pickSide(two, "ours"), "a\no1\nb\nc\n"); assert.equal(pickSide(two, "theirs"), "a\nt1\nb\nt2\nc\n"); assert.equal(pickSide(two, "both"), "a\no1\nt1\nb\nt2\nc\n");
  const broken = "a\n<<<<<<< HEAD\no1\n=======\nt1\n"; assert.equal(pickSide(broken, "theirs"), broken);
  assert.equal(pickSide("", "ours"), "");
});
test("one side changes a line and the other leaves the file alone", () => {
  assert.deepEqual(run({ 5: "x" }, {}), { lines: put(L(20), { 5: "x" }), conflicts: 0 });
  assert.deepEqual(run({}, { 5: "x" }), { lines: put(L(20), { 5: "x" }), conflicts: 0 });
  assert.deepEqual(run({}, {}), { lines: L(20), conflicts: 0 });
});
const TWO = "a\n<<<<<<< HEAD\no1\n=======\nt1\nt2\n>>>>>>> fix\nb\n<<<<<<< HEAD\n=======\nt3\n>>>>>>> fix\nc\n";
test("conflictBlocks lists each whole block with both sides", () => {
  assert.deepEqual(conflictBlocks(TWO), [{ from: 1, to: 6, top: ["o1"], bottom: ["t1", "t2"] }, { from: 8, to: 11, top: [], bottom: ["t3"] }]);
  assert.deepEqual(conflictBlocks("no markers\n"), []);
  assert.deepEqual(conflictBlocks("<<<<<<< HEAD\no1\n=======\nt1\n"), [], "a block without its end is not one");
  assert.deepEqual(conflictBlocks(`<<<<<<< HEAD\nhalf\n${TWO}`).map((b) => b.from), [3, 10], "a new start line begins again");
});
test("pickSide can solve one block and leave the others", () => {
  assert.equal(pickSide(TWO, "ours", 0), TWO.replace("<<<<<<< HEAD\no1\n=======\nt1\nt2\n>>>>>>> fix\n", "o1\n"));
  assert.equal(pickSide(TWO, "theirs", 1), TWO.replace("<<<<<<< HEAD\n=======\nt3\n>>>>>>> fix\n", "t3\n"));
  assert.equal(pickSide(TWO, "both", 5), TWO);
});
