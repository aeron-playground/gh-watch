import { test } from "node:test";
import assert from "node:assert/strict";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { named, next, now, ownInputs, play, put, stepOf } from "../src/learn/runner.ts";
import { afterText, everyLesson, neverStuck, nth as find, oldCopies, showMe, wrongTurn } from "./helpers/lesson.mjs";

const nth = (id) => find(FIRST, id);
everyLesson(FIRST, { steps: 21, early: 5 });
oldCopies(FIRST, "rebase");

test("a learner's branch name works to the end", () => {
  const p = play(FIRST);
  for (const s of FIRST.steps) {
    const inputs = s.id === "branch" ? ["git switch -c my-fix"] : ownInputs(p);
    for (const i of inputs) put(p, i);
    assert.notEqual(p.won, null, s.id);
    if (p.step >= nth("branch")) for (const t of [...inputs, named(s.text, now(p).branch), afterText(p)]) assert.doesNotMatch(JSON.stringify(t), /fix-typo|\{branch\}/, s.id);
    next(p);
  }
  assert.equal(now(p).v.prs[0].head, "you:my-fix");
});

// A usual wrong turn at a step, and what the coach must talk about.
const WRONG = [
  ["fork", ["git clone https://github.com/lumen-dev/lumen.git"], /cloned the original/],
  ["clone", ["git clone https://github.com/lumen-dev/lumen.git"], /cloned the original/],
  ["upstream", ["cd ~"], /left the project folder/],
  ["upstream", ["git remote add upstream https://github.com/you/lumen.git"], /upstream/],
  ["branch", ["git switch --detach HEAD~1"], /on a commit/],
  ["typo", ["rm README.md"], /README/],
  ["commit", ["git switch main"], /switch/],
  ["push", ["git push origin {branch}"], /-u/],
  ["review", ["gh pr close 1"], /closed/],
  ["review", ["git push origin --delete {branch}"], /closed/],
  ["review", ['git commit --amend -m "One commit"'], /no longer has the commits/],
  ["fetch", ["git pull --no-rebase upstream main"], /only downloads/],
  ["rebase", ["git merge upstream/main"], /merge/],
  ["rebase", ["touch notes.txt && git add notes.txt"], /not in a commit/],
  ["fetch", ["git revert --no-edit HEAD~2", "git revert --no-edit HEAD"], /another file/],
  ["rejected", ["git push", "git pull --no-rebase"], /merge|old copies/],
  ["lease", ["git reset --hard HEAD~2"], /README|commit/],
  ["pull", ["git switch -c other"], /main/],
  ["cleanup", ["git reset --hard HEAD~2"], /main/],
  ["cleanup", ["git switch {branch}", 'git commit --allow-empty -m "One more"', "git switch main"], /not part of the project/],
  ["push", ["git push -u origin {branch}", "gh pr create --fill", "gh pr merge 1 --squash"], /merged already/, "won"],
  ["review", ["gh pr merge 1 --squash"], /merged already/],
];
for (const turn of WRONG) wrongTurn(FIRST, turn);

test("gh repo fork --clone does the first steps in one go, and they begin as won", () => {
  const p = play(FIRST);
  put(p, "gh repo fork lumen-dev/lumen --clone");
  next(p);
  assert.deepEqual([stepOf(p).id, p.already], ["clone", true]);
  next(p);
  assert.deepEqual([stepOf(p).id, p.already], ["cd", false]);
  showMe(p);
  next(p);
  assert.deepEqual([stepOf(p).id, p.already], ["upstream", true]);
});

test("going straight to the careful push skips the rejection without a false claim", () => {
  const p = play(FIRST, nth("rejected"));
  put(p, "git push --force-with-lease");
  assert.notEqual(p.won, null);
  assert.doesNotMatch(afterText(p), /sees two different histories/);
  next(p);
  assert.deepEqual([stepOf(p).id, p.already], ["lease", true]);
});

// Lines and clicks that a lost, curious or careless learner might send at any time.
const ANY = ["git reset --hard HEAD~2", "git reset --hard HEAD~1", "rm README.md", "echo hi > README.md", "echo more >> README.md", "rm src/router.js", "echo x > docs/setup.md",
  "git switch --detach HEAD~1", "git switch main", "git switch {branch}", "git switch -c other", "git branch -D {branch}", "git branch -m {branch} renamed", "git push --force origin main",
  "git push origin {branch}:main", "git push origin --delete {branch}", "git push origin --delete main", "git remote remove origin", "git remote remove upstream", "git remote rename upstream up", "cd ~", "cd lumen",
  "gh pr close 1", "gh pr merge 1 --squash", "gh pr create --fill", "gh repo sync you/lumen", "git add .", 'git commit -am "Wip"', 'git commit --allow-empty -m "Empty"', "git commit --amend --no-edit",
  "git stash", "git stash pop", "git merge upstream/main", "git merge main", "git rebase main", "git rebase upstream/main", "git rebase --abort", "git cherry-pick HEAD~1", "git revert HEAD --no-edit", "git revert HEAD",
  "git fetch upstream", "git fetch --all", "git pull", "git pull --rebase", "git pull --no-rebase", "git pull upstream main", "git push", "git push --force", "git restore .", "git checkout HEAD~1",
  "gh repo fork lumen-dev/lumen --clone", "git clone https://github.com/lumen-dev/lumen.git", "git clone https://github.com/you/lumen.git", "git nonsense", "ls | cat", "mkdir docs", "touch notes.txt && git add notes.txt"];
neverStuck(FIRST, ANY, ["# Lumne\n", "# Lumen\nLumen is the small web server.\n", null]);
