// Runs the lesson's own path in the simulator and in real git, and compares them after every step.
import { parity } from "../../../packages/git-sim/tests/helpers/parity.mjs";
import "@gh-watch/git-sim/later";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { next, now, ownInputs, play, put, stepOf } from "../src/learn/runner.ts";

const path = [], p = play(FIRST);
for (let i = 0; i < FIRST.steps.length; i++) {
  path.push(...(stepOf(p).before?.(now(p)) ?? []));
  for (const input of ownInputs(p)) { path.push(input); put(p, input); }
  next(p);
}
parity("lesson 1's own path matches real git", path, { scenario: FIRST.scenario, noRefusals: true });
