import { test } from "node:test";
import assert from "node:assert/strict";
import { act, createWorld, exec, view } from "./helpers/sim.mjs";
import { YOU, MIRA } from "./helpers/seed.mjs";

// 200 commits, each changing one line of one of three files.
function bigWorld() {
  const names = ["a.txt", "b.txt", "c.txt"];
  const files = names.map(() => Array.from({ length: 20 }, (_, i) => `line ${i}`));
  const seed = [];
  for (let n = 0; n < 200; n++) {
    const f = n % 3;
    files[f][n % 20] = `line ${n % 20}, changed by commit ${n}`;
    const changed = n < 3 ? Object.fromEntries(names.map((p, i) => [p, files[i].join("\n") + "\n"])) : { [names[f]]: files[f].join("\n") + "\n" };
    seed.push({ by: MIRA, message: `Commit ${n}`, files: changed });
  }
  return createWorld({ user: YOU, seed });
}

// The median and the 90th percentile of 30 runs. The slowest few are left out: a pause to free memory can land on any run.
function time(run) {
  const took = [];
  for (let i = 0; i < 30; i++) { const t = performance.now(); run(i); took.push(performance.now() - t); }
  took.sort((a, b) => a - b);
  return { median: took[15], p90: took[26] };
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
  const sided = () => Array.from({ length: 30 }, () => {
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
