import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { diffLines, hunkText } from "../helpers/sim.mjs";
import { SEED } from "../helpers/seed.mjs";
import { openReal } from "../helpers/real.mjs";
import { rng, clearEdits } from "../helpers/rand.mjs";

const STARTS = ["word", "Title", "9 digits", "  indented", "# heading", "_under", "$money", "\ttabbed", "- item"];
const fileText = (lines) => lines.map((l) => l + "\n").join("");

function gitDiff(real, a, b, extra = "") {
  writeFileSync(join(real.home, "a"), fileText(a));
  writeFileSync(join(real.home, "b"), fileText(b));
  const r = real.runIn(real.home, `git diff --no-index --no-color ${extra} a b`);
  if (r.code > 1) throw new Error("git diff failed: " + r.err);
  return r.out;
}
const hunksOf = (out) => { const at = out.indexOf("@@"); return at < 0 ? [] : out.slice(at).replace(/\n$/, "").split("\n"); };

test("300 random clear edits give the same hunks as git diff", () => {
  const real = openReal(SEED);
  try {
    const check = (a, b, label) => {
      const ours = hunkText(a, b), git = hunksOf(gitDiff(real, a, b));
      assert.deepEqual(ours, git, `${label}\n--- old\n${fileText(a)}--- new\n${fileText(b)}`);
    };
    check([], [], "both empty"); check([], ["a", "b"], "old empty"); check(["a", "b"], [], "new empty"); check(["a"], ["b"], "one line each");
    const long = "héllo " + "é".repeat(60), wide = "function " + "x".repeat(100), spaced = "title with spaces   ";
    for (const head of [long, wide, spaced]) {
      const a = [head, ...Array.from({ length: 11 }, (_, i) => `  l${i}`)];
      check(a, a.map((l, i) => (i === 8 ? "  changed" : l)), "long header line");
    }
    for (let seed = 1; seed <= 300; seed++) {
      const r = rng(seed);
      const base = Array.from({ length: 30 }, (_, i) => `${r.pick(STARTS)} ${i} of the base`);
      check(base, clearEdits(r, base, 1 + r.int(4), "a"), `seed ${seed}`);
    }
  } finally { real.close(); }
});

test("free text with repeated lines: always correct, never bigger than git's diff", (t) => {
  const real = openReal(SEED);
  let same = 0;
  try {
    for (let seed = 1; seed <= 200; seed++) {
      const r = rng(seed * 7919);
      const pool = ["", "}", "  return x;", "alpha", "beta", "", "gamma", "  }", "delta"];
      const line = () => r.pick(pool);
      const a = Array.from({ length: 5 + r.int(25) }, line);
      const b = [...a];
      for (let i = 0, n = 1 + r.int(4); i < n; i++) {
        const at = r.int(b.length + 1);
        if (r.next() < 0.5) b.splice(at, r.int(3), line(), ...(r.next() < 0.4 ? [line()] : []));
        else b.splice(at, 1 + r.int(2));
      }
      const label = `seed ${seed}\n--- old\n${fileText(a)}--- new\n${fileText(b)}`;
      const edits = diffLines(a, b);
      const out = []; let at = 0;
      for (const e of edits) { assert.ok(e.a >= at, label); out.push(...a.slice(at, e.a), ...b.slice(e.b, e.b + e.bn)); at = e.a + e.an; }
      assert.deepEqual([...out, ...a.slice(at)], b, label);
      const stat = gitDiff(real, a, b, "--numstat").split("\t");
      const added = edits.reduce((n, e) => n + e.bn, 0), removed = edits.reduce((n, e) => n + e.an, 0);
      if (stat.length >= 2) assert.ok(added + removed <= Number(stat[0]) + Number(stat[1]), label);
      else assert.equal(added + removed, 0, label);
      if (JSON.stringify(hunkText(a, b)) === JSON.stringify(hunksOf(gitDiff(real, a, b)))) same++;
    }
  } finally { real.close(); }
  t.diagnostic(`same hunks as git in ${same} of 200 free-text cases`);
});

// One doubled run can sit in several places. Git without its indent rule picks one, and so must we.
test("a doubled run of lines goes where git puts it, 600 cases", () => {
  const real = openReal(SEED);
  try {
    for (let seed = 1; seed <= 600; seed++) {
      const g = rng(seed);
      const base = Array.from({ length: 8 + g.int(12) }, (_, i) => `line ${i}`);
      const k = 1 + g.int(3), at = g.int(base.length - k + 1), run = base.slice(at, at + k);
      const doubled = [...base.slice(0, at + k), ...run, ...base.slice(at + k)];
      const other = base.slice(); // gets at most one change of a unique line, a few lines from the run
      if (g.int(3)) {
        const near = g.next() < 0.5 ? at - 1 - g.int(3) : at + k + g.int(3), kind = g.int(3);
        if (near >= 0 && near < other.length) {
          if (kind === 0) other[near] = `new ${seed}`;
          else if (kind === 1) other.splice(near, 0, `new ${seed}`);
          else other.splice(near, 1);
        }
      }
      const [a, b] = g.next() < 0.5 ? [other, doubled] : [doubled, other];
      assert.deepEqual(hunkText(a, b), hunksOf(gitDiff(real, a, b, "--no-indent-heuristic")), `seed ${seed}\n--- old\n${fileText(a)}--- new\n${fileText(b)}`);
    }
  } finally { real.close(); }
});
