import { test } from "node:test";
import assert from "node:assert/strict";
import { runWalk } from "../helpers/walk.mjs";

// Replay a failure: parity(name, <its inputs>, { scenario: WALK_SEED, text: false })
for (let seed = 1; seed <= 12; seed++) {
  test(`random walk ${seed}: 120 inputs, same state as real git after each one`, () => {
    const { skipped } = runWalk(seed, 120);
    assert.ok(skipped <= 6, `walk ${seed}: the simulator refused ${skipped} of 120 inputs, more than 5 in 100`);
  });
}
