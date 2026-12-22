// Runs lesson 2's own path in the simulator and in real git, once for each answer to its two questions.
import { parity } from "../../../packages/git-sim/tests/helpers/parity.mjs";
import "@gh-watch/git-sim/later";
import { keepAction } from "../src/learn/conflict.ts";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { next, now, ownInputs, play, put, stepOf } from "../src/learn/runner.ts";

const EARLY = "git add README.md"; // with the marker lines still in it
for (const keep of ["own way", "mine", "theirs", "both", "added too early"]) {
  const path = [...CONFLICTS.setup], p = play(CONFLICTS);
  for (let i = 0; i < CONFLICTS.steps.length; i++) {
    path.push(...(stepOf(p).before?.(now(p)) ?? []));
    const question = !stepOf(p).command, choice = question && ["mine", "theirs", "both"].includes(keep);
    if (question && keep === "added too early") { path.push(EARLY); put(p, EARLY); }
    for (const input of choice ? [keepAction(now(p), "README.md", `0:${keep}`)] : ownInputs(p)) { path.push(input); put(p, input); }
    if (next(p) !== "ok") throw new Error(`${keep}: a detour after step ${i + 1}`);
  }
  parity(`lesson 2 matches real git, ${["own way", "added too early"].includes(keep) ? keep : `keep ${keep}`}`, path, { scenario: CONFLICTS.scenario, noRefusals: true });
}
