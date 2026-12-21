import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { merge3 } from "../helpers/sim.mjs";
import { SEED } from "../helpers/seed.mjs";
import { openReal } from "../helpers/real.mjs";
import { rng, clearEdits, moveLines } from "../helpers/rand.mjs";

const fileText = (lines) => lines.map((l) => l + "\n").join("");

// Git's own merges line up the files with the histogram diff, which merge-file can use since 2.44.
const HISTOGRAM = (() => {
  const real = openReal(SEED);
  try { return real.runIn(real.home, "git merge-file --diff-algorithm=histogram -p /dev/null /dev/null /dev/null").code === 0 ? "--diff-algorithm=histogram" : ""; }
  finally { real.close(); }
})();

function gitMerge(real, base, ours, theirs) {
  writeFileSync(join(real.home, "ours"), fileText(ours));
  writeFileSync(join(real.home, "base"), fileText(base));
  writeFileSync(join(real.home, "theirs"), fileText(theirs));
  const r = real.runIn(real.home, `git merge-file -p ${HISTOGRAM} -L HEAD -L base -L fix ours base theirs`);
  if (r.code < 0 || r.code > 126) throw new Error("git merge-file failed: " + r.err);
  return r;
}

test("400 random pairs of clear edits merge exactly as git merge-file does", () => {
  const real = openReal(SEED);
  try {
    const check = (base, ours, theirs, label) => {
      const m = merge3(base, ours, theirs, "HEAD", "fix"), git = gitMerge(real, base, ours, theirs);
      const where = `${label}\n--- base\n${fileText(base)}--- ours\n${fileText(ours)}--- theirs\n${fileText(theirs)}`;
      assert.equal(fileText(m.lines), git.out, where);
      assert.equal(m.conflicts, git.code, where);
    };
    const B = ["alpha one", "beta two", "gamma three", "delta four", "echo five", "fox six"];
    check(B, ["alpha one", "ours new", ...B.slice(1)], ["alpha one", "theirs new", ...B.slice(1)], "both sides add a line at the same place");
    check(B, ["alpha one", "same new", ...B.slice(1)], ["alpha one", "same new", ...B.slice(1)], "both sides add the same line at the same place");
    check(B, [B[0], ...B.slice(2)], [B[0], "beta changed", ...B.slice(2)], "one side deletes a line the other changes");
    check(B, [B[0], ...B.slice(2)], [B[0], ...B.slice(2)], "both sides delete the same line");
    check([], ["ours a", "ours b"], ["theirs a"], "empty base, both add");
    check([], ["same a"], ["same a"], "empty base, both add the same");
    check(B, [], B, "one side deletes everything");
    check(B, [], [...B.slice(0, 3), "delta changed", ...B.slice(4)], "one side deletes everything, the other changes a line");
    check(B, [...B, "ours end"], [...B, "theirs end"], "both sides add at the end");
    check(B, ["ours top", ...B], ["theirs top", ...B], "both sides add at the top");
    check(B, B, B, "nobody changed anything");
    check(B, ["alpha same", "beta ours", ...B.slice(2)], ["alpha same", ...B.slice(1)], "the same change, and one side goes one line further");
    check(B, [...B.slice(0, 2), "big ours 1", "big ours 2", ...B.slice(5)], [...B.slice(0, 2), "gamma theirs", B[3], "echo theirs", B[5]], "one big change over two small ones");
    for (let seed = 1; seed <= 400; seed++) {
      const r = rng(seed * 104729);
      const base = Array.from({ length: 24 }, (_, i) => `base line ${i} of the file`);
      let ours, theirs;
      if (seed % 5 === 0) {
        const shared = clearEdits(r, base, 1 + r.int(2), "both");
        ours = clearEdits(r, shared, 1, "ours"); theirs = clearEdits(r, shared, 1, "theirs");
      } else {
        ours = clearEdits(r, base, 1 + r.int(3), "ours"); theirs = clearEdits(r, base, 1 + r.int(3), "theirs");
      }
      check(base, ours, theirs, `seed ${seed}`);
    }
  } finally { real.close(); }
});

test("300 random moved blocks merge exactly as git's own merges do", { skip: !HISTOGRAM && "git merge-file has no --diff-algorithm before 2.44" }, () => {
  const real = openReal(SEED);
  try {
    const check = (base, ours, theirs, label) => {
      const m = merge3(base, ours, theirs, "HEAD", "fix"), git = gitMerge(real, base, ours, theirs);
      const where = `${label}\n--- base\n${fileText(base)}--- ours\n${fileText(ours)}--- theirs\n${fileText(theirs)}`;
      assert.equal(fileText(m.lines), git.out, where);
      assert.equal(m.conflicts, git.code, where);
    };
    const B = Array.from({ length: 8 }, (_, i) => `line ${i}`);
    check(B, [B[0], B[5], B[6], B[1], B[2], B[4], B[7]], [...B.slice(0, 6), "theirs new 1", "theirs new 2", ...B.slice(6)], "a moved block keeps what the other side added inside it");
    for (let seed = 1; seed <= 300; seed++) {
      const r = rng(seed * 7919), base = Array.from({ length: 16 }, (_, i) => `line ${i}`);
      const ours = clearEdits(r, moveLines(r, moveLines(r, base)), r.int(2), "ours");
      const theirs = r.int(3) ? clearEdits(r, base, 1 + r.int(2), "theirs") : clearEdits(r, moveLines(r, base), 1, "theirs");
      check(base, ours, theirs, `seed ${seed}`);
    }
  } finally { real.close(); }
});
