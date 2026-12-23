import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { combinedDiff, merge3, pickSide } from "../helpers/sim.mjs";
import { openReal } from "../helpers/real.mjs";
import { edit, parity, rm, sub, take, textChecked } from "../helpers/parity.mjs";
import { SEED } from "../helpers/seed.mjs";
import { rng, clearEdits } from "../helpers/rand.mjs";
import { c, clash, docs, name, port, typo } from "../helpers/steps.mjs";

const see = ["git diff", "git diff README.md", "git diff --staged", "git diff HEAD"];
const other = sub("README.md", "Read docs/setup.md", "Look at docs/setup.md");
// Two conflicts in one file, far apart: line 2 and line 11.
const twice = ["git switch -c fix", typo, docs, c("Fix two lines"), "git switch main", sub("README.md", "teh small", "a tiny"), other, c("Say two things")];
const close = ["git switch -c fix", typo, sub("README.md", "It logs every request.", "It logs each request."), c("Fix two lines"),
  "git switch main", sub("README.md", "teh small", "a tiny"), sub("README.md", "It logs every request.", "It logs nothing."), c("Say two things")];
const half = (w) => edit("README.md", pickSide(w.repos[w.me].work.files["README.md"], "ours", 0));

parity("git diff in a stopped merge", [...clash, "git merge fix", ...see]);
parity("git diff in a stopped rebase", [...clash, "git rebase fix", ...see]);
parity("git diff in a stopped cherry-pick", [...clash, "git cherry-pick fix", ...see]);
parity("git diff after a stash pop that conflicts", [typo, "git stash", sub("README.md", "teh small", "a tiny"), c("Say tiny"), "git stash pop", ...see]);
for (const side of ["ours", "theirs", "both"]) parity(`git diff after picking ${side}, before git add`, [...clash, "git merge fix", take("README.md", side), ...see, "git add README.md", ...see]);
parity("git diff after writing something new", [...clash, "git merge fix", take("README.md", "ours"), sub("README.md", "a tiny", "the best"), ...see]);
parity("git diff with two conflicts far apart, then one of them fixed", [...twice, "git merge fix", ...see, half, ...see]);
parity("git diff with two conflicts near each other", [...close, "git merge fix", ...see, half, ...see]);
parity("git diff with clean changes next to a conflict", ["git switch -c fix", typo, port, docs, c("Fix"), "git switch main", name, sub("README.md", "teh small", "a tiny"), c("Tiny"), "git merge fix", ...see]);
parity("git diff when both sides added the file", ["git switch -c fix", edit("new.txt", "one\ntwo\n"), "git add .", c("Add"), "git switch main", edit("new.txt", "one\nthree\n"), "git add .", c("Add too"), "git merge fix", ...see]);
parity("git diff when one side deleted the file", ["git switch -c fix", rm("docs/setup.md"), c("Delete"), "git switch main", sub("docs/setup.md", "Setup", "Set up"), c("Change"), "git merge fix", "git diff", "git diff --staged"]);
// docs/setup.md comes before src/server.js by name, and a.txt before both.
parity("git diff shows files with two sides first, then the others by name", [edit("a.txt", "a\n"), "git add .", c("Add a"), "git switch -c fix", port, rm("docs/setup.md"), typo, c("Fix"), "git switch main",
  sub("src/server.js", "8080", "7070"), sub("README.md", "teh small", "a tiny"), sub("docs/setup.md", "Setup", "Set up"), c("Change"), "git merge fix", sub("a.txt", "a", "b"), "git diff", "git diff docs/setup.md a.txt",
  sub("docs/setup.md", "Set up", "Start"), "git diff", "git diff docs/setup.md", "rm docs/setup.md", "git diff"]);
parity("git diff when the file in conflict is gone", [...clash, "git merge fix", "rm README.md", ...see]);

parity("git diff cuts a long heading", ["git switch -c fix", edit("a.txt", `${"long ".repeat(30)}\n  1\n  2\n  3\n  4\n  5\n`), "git add .", c("Add"), "git switch main",
  edit("a.txt", `${"long ".repeat(30)}\n  1\n  2\n  3\n  4\n  six\n`), "git add .", c("Add too"), "git merge fix", ...see]);

const fileText = (lines) => lines.map((l) => l + "\n").join("");
const [FROM, TO] = (process.env.SEEDS ?? "1-150").split("-").map(Number); // SEEDS=1-3000 for a long local run
test("random conflicts show in git diff exactly as in git", (t) => {
  const real = openReal(SEED);
  try {
    if (!textChecked(real.runIn(real.home, "git --version").out.trim())) return t.skip("another git version");
    for (let seed = FROM; seed <= TO; seed++) {
      const r = rng(seed * 7919), base = Array.from({ length: 12 + r.int(19) }, (_, i) => (i % 5 ? `  base line ${i} of the file` : `part ${i} of the file`));
      const ours = clearEdits(r, base, 1 + r.int(3), "ours"), theirs = clearEdits(r, base, 1 + r.int(3), "theirs");
      let now = fileText(merge3(base, ours, theirs, "HEAD", "fix").lines);
      if (r.int(3) === 0) now = pickSide(now, r.pick(["ours", "theirs", "both"]), r.int(2));
      if (r.int(4) === 0) now = fileText(clearEdits(r, now.split("\n").slice(0, -1), 1, "new"));
      const top = fileText(ours), bottom = fileText(theirs);
      for (const [file, text] of [["top", top], ["bottom", bottom], ["README.md", now]]) writeFileSync(join(file === "README.md" ? real.dir : real.home, file), text);
      const run = real.runIn(real.dir, 'a=$(git hash-object -w ../top) && b=$(git hash-object -w ../bottom) && printf "0 %040d\\tREADME.md\\n100644 $a 2\\tREADME.md\\n100644 $b 3\\tREADME.md\\n" 0 | git update-index --index-info && git diff');
      assert.equal(run.code, 0, run.err);
      const theirsText = run.out.split("\n").slice(4).join("\n"); // after "diff --cc", "index", "---" and "+++"
      assert.equal(combinedDiff(top, bottom, now).map((l) => l + "\n").join(""), theirsText, `seed ${seed}\n--- top\n${top}--- bottom\n${bottom}--- now\n${now}`);
    }
  } finally { real.close(); }
});
