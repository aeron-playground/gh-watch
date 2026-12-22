import { test } from "node:test";
import assert from "node:assert/strict";
import { act, createWorld, describe, exec, snapshot } from "./helpers/sim.mjs";
import { world } from "./helpers/parity.mjs";
import { bigWorld } from "./helpers/big.mjs";
import { CLONED, GITHUB, SEED, SETUP } from "./helpers/seed.mjs";
import { c, clash, port, typo } from "./helpers/steps.mjs";

const LINES = ["git status", 'git commit -m "x"', "git push", "git push -u origin fix", "git rebase main", "git fetch upstream", "git pull", "gh repo fork", "gh pr create --fill",
  "cd ..", "cd lumen", "git switch main", "git add README.md", "git merge fix", "git reset --hard HEAD~1", 'echo "hi" > notes.txt', "git", "gti", "git tag v1"];
const note = { type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "Add a port note", files: { "docs/setup.md": SETUP + "The port is 8080.\n" } };

test("describe never changes the world", () => {
  for (const w of [createWorld(SEED), createWorld(GITHUB), world(["git switch -c fix", typo, c("Fix a typo")], CLONED), world([...clash, "git merge fix"])]) {
    const s = snapshot(w), n = Object.keys(w.objects).length;
    for (const l of LINES) describe(w, l);
    assert.equal(snapshot(w), s); assert.equal(Object.keys(w.objects).length, n);
  }
});

test("describe says what each command would do here", () => {
  const w = world(["git switch -c fix", typo, "git add README.md"], CLONED);
  assert.equal(describe(w, 'git commit -m "Fix"'), "Makes a new commit on fix.");
  assert.equal(describe(w, "git status"), "Changes nothing. It only shows information.");
  assert.equal(describe(w, "git push"), "Git would stop here: The current branch fix has no upstream branch.");
  assert.equal(describe(w, "git restore --staged README.md"), "Unstages 1 file.");
  assert.equal(describe(w, "git switch main"), "Switches to main.");
  for (const bad of ["git", "gh", "git commit -m 'open", "gti status", ""]) assert.equal(describe(w, bad), null, bad);
  const made = world(["git switch -c fix", typo, c("Fix a typo")], CLONED);
  assert.equal(describe(made, "git push -u origin fix"), "Sends 1 commit to you/lumen.");
  assert.equal(describe(made, "git switch --detach HEAD~1").replace(/[0-9a-f]{7}/, "<id>"), "Switches to commit <id>.");
  assert.equal(describe(made, "git branch -D main"), "Deletes the branch main.");
  assert.equal(describe(world([typo]), "git add README.md"), "Stages 1 file.");
  assert.equal(describe(createWorld(SEED), 'echo "hi" > notes.txt'), "Changes 1 file in your folder.");
});

test("describe names copies, transfers and places", () => {
  const fresh = createWorld(CLONED);
  assert.equal(describe(fresh, "git fetch upstream"), "Brings nothing new from lumen-dev/lumen.");
  act(fresh, note);
  assert.equal(describe(fresh, "git fetch upstream"), "Brings 1 new commit from lumen-dev/lumen.");
  const two = world([note, "git fetch upstream", "git switch -c fix", typo, c("Fix a typo"), port, c("Change the port")], CLONED);
  assert.equal(describe(two, "git rebase upstream/main"), "Copies your 2 commits onto upstream/main.");
  assert.equal(describe(createWorld(GITHUB), "gh repo fork lumen-dev/lumen"), "Makes your fork you/lumen on GitHub.");
  assert.equal(describe(world(["gh repo fork lumen-dev/lumen"], GITHUB), "gh repo clone you/lumen"), "Copies you/lumen to your laptop in the folder lumen.");
  assert.equal(describe(world(["cd .."], CLONED), "cd lumen"), "Moves into lumen.");
  assert.equal(describe(world([note], CLONED), "gh repo sync you/lumen"), "Copies 1 commit from lumen-dev/lumen to you/lumen on GitHub.");
});

test("describe names merges, conflicts, refusals and pull requests", () => {
  assert.equal(describe(world([...clash]), "git merge fix"), "Stops at a conflict in README.md.");
  assert.equal(describe(world(["git switch -c fix", typo, c("Fix a typo"), "git switch main"]), "git merge fix"), "Moves main forward to fix.");
  assert.equal(describe(world([typo, c("Fix a typo"), "git reset --hard HEAD~1"]), "git reset --hard HEAD@{1}").replace(/[0-9a-f]{7}/, "<id>"), "Moves main to commit <id>.");
  const behind = world([typo, c("Fix a typo")], CLONED);
  act(behind, { type: "push", by: "jonas", repo: "you/lumen", branch: "main", message: "Note", files: { "notes.md": "n\n" } });
  assert.equal(describe(behind, "git push"), "GitHub would refuse this push: it has commits you have not fetched yet.");
  assert.match(describe(createWorld(SEED), "git tag v1"), /does not have "git tag" yet/);
  const PUSHED = ["git switch -c fix", typo, c("Fix a typo"), "git push -u origin fix"];
  assert.equal(describe(world(PUSHED, CLONED), "gh pr create --fill"), "Opens pull request #1 from you:fix into main.");
  assert.equal(describe(world([...PUSHED, "gh pr create --fill"], CLONED), "gh pr merge 1 --merge"), "Merges pull request #1.");
});

test("describe takes under 5 ms with 200 commits, in the best of three rounds", () => {
  const w = bigWorld();
  exec(w, "git switch -c side HEAD~5");
  act(w, { type: "edit", path: "side.txt", text: "side\n" }); // a new file, so the rebase has no conflict
  exec(w, 'git add side.txt && git commit -m "Side"');
  assert.equal(describe(w, "git rebase main"), "Copies your 1 commit onto main.");
  for (let i = 0; i < 20; i++) describe(w, "git rebase main"); // the engine compiles new code over its first calls
  const round = () => { // the middle one of 30 calls
    const took = Array.from({ length: 30 }, () => { const t = performance.now(); describe(w, "git rebase main"); return performance.now() - t; });
    return took.sort((a, b) => a - b)[15];
  };
  const best = Math.min(round(), round(), round()); // a busy machine can spoil a round, slow code spoils all three
  assert.ok(best < 5, `median ${best.toFixed(2)} ms`);
});

test("describe quotes the part of a chain that stops", () => {
  assert.equal(describe(createWorld(CLONED), "git switch -c fix && git push"), "Git would stop here: The current branch fix has no upstream branch.");
});
