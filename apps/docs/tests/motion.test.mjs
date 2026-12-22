import { test } from "node:test";
import assert from "node:assert/strict";
import { createMover } from "../src/learn/motion.ts";

// A clock that only moves when the test says so.
function setup() {
  let time = 0, next = null;
  const clock = { now: () => time, ask: (f) => { next = f; return 1; }, drop: () => { next = null; } };
  const seen = [], mover = createMover((moved) => seen.push(new Map(moved)), clock);
  const pass = (ms) => { time += ms; const f = next; next = null; f?.(); };
  return { mover, seen, pass, asked: () => next !== null };
}
const A = { x: 0, y: 0 }, B = { x: 100, y: 40 };

test("a new thing is placed at once, with no motion", () => {
  const { mover, seen, asked } = setup();
  mover.to("a", B, true);
  mover.flush();
  assert.deepEqual(seen, [new Map([["a", B]])]);
  assert.equal(asked(), false);
  assert.equal(mover.awake(), false);
});

test("a move ends exactly on its target, and the loop sleeps after it", () => {
  const { mover, seen, pass, asked } = setup();
  mover.to("a", A, false);
  mover.to("a", B, true);
  mover.flush();
  assert.equal(mover.awake(), true);
  pass(100);
  const { x } = mover.at("a");
  assert.ok(x > 0 && x < 100);
  for (let i = 0; i < 10; i++) pass(100);
  assert.deepEqual(mover.at("a"), B);
  assert.deepEqual(seen.at(-1).get("a"), B);
  assert.equal(asked(), false);
  assert.equal(mover.awake(), false);
});

test("finish() jumps to the target in the same moment", () => {
  const { mover, seen, pass, asked } = setup();
  mover.to("a", A, false);
  mover.to("a", B, true);
  pass(50);
  mover.finish();
  assert.deepEqual(seen.at(-1).get("a"), B);
  assert.equal(asked(), false);
  const count = seen.length;
  mover.finish(); // nothing moves, so nothing is drawn
  assert.equal(seen.length, count);
});

test("a second move starts from where the thing is now", () => {
  const { mover, pass } = setup();
  mover.to("a", A, false);
  mover.to("a", B, true);
  pass(120);
  const half = mover.at("a");
  mover.to("a", { x: -200, y: 0 }, true);
  assert.deepEqual(mover.at("a"), half);
  pass(1);
  assert.ok(Math.abs(mover.at("a").x - half.x) < 5);
  pass(2000);
  assert.deepEqual(mover.at("a"), { x: -200, y: 0 });
});

test("asking for the same target again does not stop or restart a move", () => {
  const { mover, pass } = setup();
  mover.to("a", A, false);
  mover.to("a", B, true);
  pass(200);
  const { x } = mover.at("a");
  mover.to("a", { ...B }, false);
  mover.to("a", { ...B }, true);
  assert.equal(mover.at("a").x, x);
  pass(300);
  assert.deepEqual(mover.at("a"), B);
});

test("a move without animation stops a running one", () => {
  const { mover, seen, pass, asked } = setup();
  mover.to("a", A, false);
  mover.to("a", B, true);
  pass(50);
  mover.to("a", A, false);
  mover.flush();
  assert.deepEqual(seen.at(-1).get("a"), A);
  pass(50);
  assert.equal(asked(), false);
});

test("a thing that is gone is not drawn any more", () => {
  const { mover, seen, pass } = setup();
  mover.to("a", A, false);
  mover.flush();
  mover.to("a", B, true);
  mover.forget("a");
  const count = seen.length;
  pass(50);
  assert.equal(seen.length, count);
  assert.equal(mover.at("a"), undefined);
  assert.equal(mover.awake(), false);
});
