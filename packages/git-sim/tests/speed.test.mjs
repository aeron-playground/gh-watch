import { test } from "node:test";
import assert from "node:assert/strict";
import { act, createWorld, describe, exec, view } from "./helpers/sim.mjs";
import { bigWorld } from "./helpers/big.mjs";

const WARM = 20, RUNS = WARM + 30; // the engine compiles new code over its first calls, so those runs are not timed

// The median and the 90th percentile of 30 runs, after the warm-up runs.
function time(run) {
  const took = [];
  for (let i = 0; i < WARM; i++) run(i);
  for (let i = WARM; i < RUNS; i++) { const t = performance.now(); run(i); took.push(performance.now() - t); }
  took.sort((a, b) => a - b);
  return { median: took[15], p90: took[26] }; // not the slowest: a pause to free memory can land on any run
}
const ok = (w, line) => { const r = exec(w, line); assert.equal(r.err, undefined, `${line}: ${r.err}`); };

test("common commands and the view stay under 5 ms on a 200-commit history", () => {
  const w = bigWorld();
  const runs = {
    "git status": () => ok(w, "git status"),
    "git log --oneline -n 10": () => ok(w, "git log --oneline -n 10"),
    "git log --oneline": () => ok(w, "git log --oneline"),
    "git log --all --oneline": () => ok(w, "git log --all --oneline"),
    "git reflog": () => ok(w, "git reflog"),
    "git diff HEAD~5": () => ok(w, "git diff HEAD~5"),
    "git switch -c s<i>": (i) => ok(w, `git switch -c s${i}`),
    "edit + git commit -am": (i) => { act(w, { type: "edit", path: "a.txt", text: `edit ${i}\n` }); ok(w, `git commit -am "Edit ${i}"`); },
    "view(world)": () => view(w),
  };
  for (const [name, run] of Object.entries(runs)) {
    const { median, p90 } = time(run);
    assert.ok(median < 5 && p90 < 5, `${name}: median ${median.toFixed(2)} ms, 90th percentile ${p90.toFixed(2)} ms`);
  }
});

test("a rebase and a merge stay under 5 ms on a 200-commit history", () => {
  const sided = () => Array.from({ length: RUNS }, () => {
    const w = bigWorld();
    ok(w, "git switch -c side HEAD~5");
    act(w, { type: "edit", path: "side.txt", text: "side\n" });
    ok(w, "git add side.txt"); ok(w, 'git commit -m "Side"');
    return w;
  });
  const onSide = sided(), onMain = sided().map((w) => { ok(w, "git switch main"); return w; });
  const runs = { "git rebase main": (i) => ok(onSide[i], "git rebase main"), "git merge --no-ff side": (i) => ok(onMain[i], 'git merge --no-ff -m "Merge side" side') };
  for (const [name, run] of Object.entries(runs)) {
    const { median, p90 } = time(run);
    assert.ok(median < 5 && p90 < 5, `${name}: median ${median.toFixed(2)} ms, 90th percentile ${p90.toFixed(2)} ms`);
  }
});

test("fetch, a lease push, pull --rebase and describe stay under 5 ms on a 200-commit history", () => {
  const ready = (make) => Array.from({ length: RUNS }, (_, i) => make(bigWorld("cloned"), i));
  const team = (w, repo, i) => act(w, { type: "push", by: "jonas", repo, branch: "main", message: `Team ${i}`, files: { "team.txt": `team ${i}\n` } });
  const mine = (w, i) => { act(w, { type: "edit", path: "side.txt", text: `side ${i}\n` }); ok(w, "git add side.txt"); ok(w, `git commit -m "Side ${i}"`); };
  const fetching = ready((w, i) => { team(w, "lumen-dev/lumen", i); return w; });
  const leasing = ready((w, i) => { ok(w, "git switch -c side"); mine(w, i); ok(w, "git push -u origin side"); ok(w, `git commit --amend -m "Side again ${i}"`); return w; });
  const pulling = ready((w, i) => { team(w, "you/lumen", i); mine(w, i); return w; });
  const describing = ready((w, i) => { ok(w, "git switch -c side HEAD~5"); mine(w, i); return w; });
  const runs = {
    "git fetch upstream": (i) => ok(fetching[i], "git fetch upstream"),
    "git push --force-with-lease": (i) => ok(leasing[i], "git push --force-with-lease"),
    "git pull --rebase": (i) => ok(pulling[i], "git pull --rebase"),
    'describe(w, "git rebase main")': (i) => assert.ok(describe(describing[i], "git rebase main")),
  };
  for (const [name, run] of Object.entries(runs)) {
    const { median, p90 } = time(run);
    assert.ok(median < 5 && p90 < 5, `${name}: median ${median.toFixed(2)} ms, 90th percentile ${p90.toFixed(2)} ms`);
  }
});
