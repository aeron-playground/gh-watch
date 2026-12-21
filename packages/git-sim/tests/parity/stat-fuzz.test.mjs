import { test } from "node:test";
import * as sim from "../helpers/sim.mjs";
import { step, edit } from "../helpers/parity.mjs";
import { openReal } from "../helpers/real.mjs";
import { SEED } from "../helpers/seed.mjs";
import { rng } from "../helpers/rand.mjs";

const body = (name, n, tag) => Array.from({ length: n }, (_, i) => `${name.slice(-12)} ${tag} ${i}`).join("\n") + (n ? "\n" : "");

// Names of 2 to 100 letters and changes of up to 800 lines, so the picture has to shorten both.
function inputs(seed) {
  const g = rng(seed), files = [];
  for (let f = 1 + g.int(6); f > 0; f--) {
    const len = 1 + g.int(g.next() < 0.3 ? 95 : 14);
    const name = (g.next() < 0.3 ? "docs/f" : "f") + Array.from({ length: len }, () => "abcdefghij_-"[g.int(12)]).join("") + ".txt";
    if (!files.some((x) => x.name === name)) files.push({ name, before: g.next() < 0.2 ? 0 : g.int(400), keep: g.next(), after: g.int(g.next() < 0.5 ? 12 : 400) });
  }
  const setup = files.filter((x) => x.before).map((x) => edit(x.name, body(x.name, x.before, "old")));
  const change = files.filter((x) => x.before || x.after).map((x) => {
    const keep = Math.floor(x.before * x.keep);
    const text = body(x.name, keep, "old") + body(x.name, Math.min(x.after, 400 - keep), "new");
    return edit(x.name, text || null);
  });
  return [...setup, "git add -A", 'git commit -m "Old"', "git switch -c wide", ...change, "git add -A", 'git commit -m "Wide"', "git switch main", "git merge wide"];
}

test("the picture after a merge matches git for 30 random sets of files", () => {
  for (let seed = 1; seed <= 30; seed++) {
    const world = sim.createWorld(SEED), real = openReal(SEED);
    try {
      inputs(seed).forEach((x, i) => {
        if (!step(world, real, x, `seed ${seed} step ${i + 1}`)) throw new Error(`seed ${seed} step ${i + 1}: the simulator refused`);
      });
    } finally { real.close(); }
  }
});
