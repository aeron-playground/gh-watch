import { test } from "node:test";
import assert from "node:assert/strict";
import { act, createWorld, describe, exec, snapshot } from "./helpers/sim.mjs";
import { edit, rm, sub, world } from "./helpers/parity.mjs";
import { bigWorld } from "./helpers/big.mjs";
import { CLONED, GITHUB, SEED, SETUP } from "./helpers/seed.mjs";
import { c, clash, port, typo } from "./helpers/steps.mjs";
import { WALK_SEED, nextInput, rng } from "./helpers/walk.mjs";
import { filesAt, blobText, headId, isAncestor } from "./helpers/sim.mjs";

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
  assert.equal(describe(w, "git push"), "Git would stop: Your branch follows nothing yet.");
  assert.equal(describe(w, "git restore --staged README.md"), "Unstages 1 file.");
  assert.equal(describe(w, "git switch main"), "Switches to main.");
  for (const bad of ["git", "gh", "git commit -m 'open", "gti status", ""]) assert.equal(describe(w, bad), null, bad);
  const made = world(["git switch -c fix", typo, c("Fix a typo")], CLONED);
  assert.equal(describe(made, "git push -u origin fix"), "Sends 1 commit to you/lumen.");
  assert.equal(describe(made, "git switch --detach HEAD~1").replace(/[0-9a-f]{7}/, "<id>"), "Switches to commit <id>.");
  assert.equal(describe(made, "git branch -D main"), "Deletes the branch main.");
  assert.equal(describe(world([typo]), "git add README.md"), "Stages 1 file.");
  assert.equal(describe(createWorld(SEED), 'echo "hi" > README.md'), "Changes 1 file in your folder.");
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
  assert.equal(describe(world(["cd .."], CLONED), "cd lumen"), "Moves to the folder lumen.");
  assert.equal(describe(world([note], CLONED), "gh repo sync you/lumen"), "Copies 1 commit from lumen-dev/lumen to you/lumen on GitHub.");
});

test("describe names merges, conflicts, refusals and pull requests", () => {
  assert.equal(describe(world([...clash]), "git merge fix"), "Stops at a conflict in README.md.");
  assert.equal(describe(world(["git switch -c fix", typo, c("Fix a typo"), "git switch main"]), "git merge fix"), "Moves main forward to fix.");
  assert.equal(describe(world([typo, c("Fix a typo"), "git reset --hard HEAD~1"]), "git reset --hard HEAD@{1}").replace(/[0-9a-f]{7}/, "<id>"), "Moves main to commit <id>.");
  const behind = world([typo, c("Fix a typo")], CLONED);
  act(behind, { type: "push", by: "jonas", repo: "you/lumen", branch: "main", message: "Note", files: { "notes.md": "n\n" } });
  assert.equal(describe(behind, "git push"), "GitHub would refuse this push: it has commits you did not fetch.");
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
  assert.equal(describe(createWorld(CLONED), "git switch -c fix && git push"), "Makes the branch fix and switches to it. Git would stop: Your branch follows nothing yet.");
});

const LEFT = ["git switch -c fix", typo, c("Fix a typo"), "git switch main"]; // a branch with one commit, main without it
const said = (steps, line, seed) => describe(world(steps, seed), line)?.replace(/\b[0-9a-f]{7}\b/g, "<id>");
const says = (rows) => { for (const [steps, line, want, seed = CLONED] of rows) assert.equal(said(steps, line, seed), want, line); };

test("describe names what a shell command makes, changes and deletes", () => says([
  [[], "mkdir web", "Makes the folder web."],
  [["mkdir web"], "rm -r web", "Deletes the folder web."],
  [[], 'echo "hi" > notes.txt', "Makes 1 file in your folder."],
  [[], "rm README.md", "Deletes 1 file in your folder."],
  [[], "cd ..", "Moves to your home folder."],
  [[], "clear", "Clears the screen."],
]));

test("describe names a change to the remotes and to what a branch follows", () => says([
  [[], "git remote add mira https://github.com/mira/lumen.git", "Saves this address under the name mira."],
  [[], "git remote remove upstream", "Forgets the remote upstream and its labels."],
  [[], "git remote rename origin mine", "Renames the remote origin to mine."],
  [[], "git branch -u upstream/main", "Makes main follow upstream/main."],
  [[], "git branch --unset-upstream", "Makes main follow nothing."],
  [[...LEFT, "git switch fix", "git push origin fix"], "git push -u origin fix", "Makes fix follow origin/fix."],
  [[...LEFT, "git switch fix", "git push -u origin fix", "git reset --hard HEAD~1"], "git push --force-with-lease", "Replaces fix on you/lumen with your version."],
  [[...LEFT, "git switch fix", "git push -u origin fix", "git commit --amend -m Again"], "git push --force", "Replaces fix on you/lumen with your version."],
  [[typo, c("Fix a typo"), "git push", note], "gh repo sync you/lumen --force", "Replaces main on you/lumen with the original's version."],
  [[...LEFT, "git switch fix", "git push -u origin fix", port, c("Change the port")], "git push --force", "Sends 1 commit to you/lumen."],
]));

test("describe names the stash, not the commits inside it", () => says([
  [[typo], "git stash", "Puts your changes aside in the stash."],
  [[typo, "git stash"], "git stash pop", "Brings your changes back from the stash."],
  [[typo, "git stash"], "git stash drop", "Throws away one set of saved changes."],
  [[], "git stash", "Changes nothing."],
]));

test("describe names the way out of a stopped command", () => {
  const picked = [...clash, "git cherry-pick fix"], merged = [...clash, "git merge fix"], based = [...clash, "git switch fix", "git rebase main"];
  says([
    [merged, "git merge --quit", "Forgets the merge. Your files stay as they are.", SEED],
    [based, "git rebase --quit", "Forgets the rebase. Your files stay as they are.", SEED],
    [picked, "git cherry-pick --quit", "Forgets the cherry-pick. Your files stay as they are.", SEED],
    [merged, "git merge --abort", "Gives up the merge. Your branch goes back to how it was.", SEED],
    [based, "git rebase --abort", "Gives up the rebase. Your branch goes back to how it was.", SEED],
    [based, "git rebase --skip", "Leaves this commit out and goes on.", SEED],
    [merged, "git add README.md", "Marks 1 file as solved.", SEED],
    [merged, "git checkout --ours README.md", "Puts your version in README.md.", SEED],
    [merged, "git restore --theirs README.md", "Puts the other version in README.md.", SEED],
    [based, "git checkout --ours README.md", "Puts the other version in README.md.", SEED],
    [based, "git checkout --theirs .", "Puts your version in README.md.", SEED],
    [[...merged, port], "git checkout --ours README.md src/server.js", "Throws away your changes in 1 file. Puts your version in README.md.", SEED],
    [[...merged, "git checkout --ours README.md"], "git checkout --ours README.md", "Changes nothing.", SEED],
    [["git switch -c fix", rm("docs/setup.md"), c("Delete"), "git switch main", sub("docs/setup.md", "Setup", "Set up"), c("Change"), "git merge fix"], "git restore --theirs docs/setup.md", "Deletes 1 file in your folder.", SEED],
    [[...merged, edit("README.md", "My own words\n")], "git checkout --ours README.md", "Throws away your changes in 1 file. Puts your version in README.md.", SEED],
    [merged, "git checkout --ours main", "Git would stop: This option only takes files, like git checkout --ours README.md.", SEED],
    [merged, "git reset", "Forgets the merge. Your files stay as they are.", SEED],
    [[typo, c("Fix a typo"), port, c("Change the port"), "git switch -c old HEAD~2", clash[1], c("Another way"), "git cherry-pick main~1 main"], "git reset", "Forgets the commit that stopped. The cherry-pick still waits.", SEED],
    [merged, "git reset --hard", "Throws away your changes in 1 file. Gives up the merge.", SEED],
    [[...merged, "git add ."], 'git commit -m "Join"', "Joins fix into main with a merge commit.", SEED],
    [[...picked, "git add ."], "git cherry-pick --continue", "Copies 1 commit onto main.", SEED],
  ]);
});

test("describe says when changes are thrown away", () => says([
  [[typo], "git reset --hard", "Throws away your changes in 1 file."],
  [[typo, "git add ."], "git reset --hard", "Throws away your changes in 1 file."],
  [[typo], "git restore .", "Throws away your changes in 1 file."],
  [[typo], "git checkout -- README.md", "Throws away your changes in 1 file."],
  [[typo, c("Fix a typo"), port], "git reset --hard HEAD~1", "Throws away your changes in 1 file. Takes 1 commit off main."],
  [[typo, c("Fix a typo")], "git reset --hard HEAD~1", "Takes 1 commit off main. Your files go back too."],
  [[typo, c("Fix a typo")], "git reset HEAD~1", "Takes 1 commit off main. Your files stay as they are."],
  [[typo, c("Fix a typo"), port, c("Change the port")], "git reset --soft HEAD~2", "Takes 2 commits off main. Your files stay as they are."],
  [["rm README.md"], "git restore README.md", "Brings back 1 file in your folder."],
  [[], "git reset --hard", "Changes nothing."],
]));

test("describe names branches and commits the way the learner typed them", () => says([
  [[], "git switch -c fix", "Makes the branch fix and switches to it."],
  [[], "git branch -m trunk", "Renames the branch main to trunk."],
  [LEFT, "git branch -m fix typo", "Renames the branch fix to typo."],
  [LEFT, 'git merge --no-ff -m "Join" fix', "Joins fix into main with a merge commit."],
  [[...LEFT, "git branch other"], "git cherry-pick fix", "Copies 1 commit onto main."],
  [[typo, c("Fix a typo"), port], "git commit -a --amend --no-edit", "Replaces the last commit on main with a new one."],
  [[note], "git pull upstream main", "Brings 1 new commit. Moves main forward to upstream/main."],
  [[...LEFT, "git branch also fix", "git branch zoo fix"], "git merge zoo", "Moves main forward to zoo."],
  [[...LEFT, "git branch also fix", port, c("Change the port")], "git rebase fix", "Copies your 1 commit onto fix."],
  [[...LEFT, "git branch also fix", port, c("Change the port")], "git rebase also", "Copies your 1 commit onto also."],
  [[typo, c("Fix a typo"), port, c("Change the port")], "git revert HEAD HEAD~1", "Makes 2 new commits on main."],
]));

test("describe says the main thing a command does, and names what else it moves", () => says([
  ...["git reset HEAD~1", "git reset --soft HEAD~1"].map((line) => [[typo, c("Fix a typo"), "git switch --detach"], line, "Takes 1 commit off HEAD. Your files stay as they are."]),
  [[typo, c("Fix a typo"), "git switch --detach"], "git reset --hard HEAD~1", "Takes 1 commit off HEAD. Your files go back too."],
  [[typo, c("Fix a typo"), "git switch --detach HEAD~1"], "git reset --hard main", "Moves HEAD to commit <id>."],
  [[...LEFT, "git switch fix"], "git checkout main -- README.md", "Changes 1 file in your folder. Stages 1 file."],
  [LEFT, "git merge --squash fix", "Changes 1 file in your folder. Stages 1 file."],
  [[...clash, "git merge fix", { type: "edit", path: "README.md", text: world(clash).repos.laptop.work.files["README.md"] }], "git checkout fix -- README.md", "Changes 1 file in your folder. Marks 1 file as solved."],
  [[typo, "git stash", typo, c("Fix a typo")], "git stash apply", "Changes nothing. It only shows information."],
  [[...LEFT, "git switch fix", "git push -u origin fix"], "git push origin --delete fix", "Deletes the branch fix on you/lumen."],
  [[...LEFT, "git switch fix", "git push -u origin fix", "gh pr create --fill"], "git push origin --delete fix", "Deletes the branch fix on you/lumen. That closes pull request #1."],
  [[...LEFT, "git switch fix", "git push -u origin fix", "gh pr create --fill"], "gh pr close 1", "Closes pull request #1."],
  [["git remote remove upstream", "git remote add upstream https://github.com/lumen-dev/lumen.git"], "git fetch upstream", "Makes your label upstream/main."],
]));

test("describe says in plain words why a command stops", () => says([
  [[typo], 'git commit -m "x"', "Git would stop: Stage a change first, like git add README.md."],
  [[...LEFT, 'echo "x" > README.md'], "git switch fix", "Git would stop: Your changes are in the way."],
  [[...LEFT, "git switch fix", "git branch -u upstream/main"], "git push", "Git would stop: Your branch follows a branch with another name."],
  [[note, typo, c("Fix a typo")], "git pull upstream main", "Brings 1 new commit from lumen-dev/lumen. Git would stop: Both sides have new commits."],
  [LEFT, "git branch -d nope", "Git would stop: No branch has that name."],
  [[], "gh pr view 7", "gh would stop: There is no such pull request."],
  [[...clash, "git merge fix", "git add ."], "git pull upstream main", "The simulator cannot pull in the middle of a merge."],
  [[], "cat nope", "The shell would stop: Nothing here has that name."],
]));

test("describe tells the parts of a chain one after the other", () => says([
  [[typo], 'git add . && git commit -m "x"', "Stages 1 file. Makes a new commit on main."],
  [[], "git status; mkdir web", "Makes the folder web."],
  [[note, "git switch -c fix", typo, c("Fix a typo")], "git fetch upstream && git merge upstream/main", "Brings 1 new commit from lumen-dev/lumen. Joins upstream/main into fix with a merge commit."],
  [[typo], 'git add . && git tag v1 && git push', 'The simulator does not have "git tag" yet.'],
  [[], "git status && git log", "Changes nothing. It only shows information."],
]));

test("describe stays silent while a word is only half typed", () => {
  const w = world(LEFT, CLONED);
  for (const l of ["git nonsense", "git reb", "gh pr vie", "gh pul", "git switch ma", "git merge upst", "cat READ"]) assert.equal(describe(w, l), null, l);
  assert.equal(describe(w, "git switch nope"), "Git would stop: No branch has that name.");
});

test("describe gives no answer for a line of more than nine commands, so typing never waits", () => {
  const w = bigWorld(), nine = "git status; ".repeat(9).trim(), t = performance.now();
  assert.equal(describe(w, nine), "Changes nothing. It only shows information.");
  assert.equal(describe(w, "ls;".repeat(660)), null);
  assert.ok(performance.now() - t < 100, `${(performance.now() - t).toFixed(0)} ms`);
});

// Lines a learner may try in any state, next to the walk's own.
const TRIES = (b) => ["mkdir web", "rm notes.txt", "rm -r app", "touch notes.txt", 'echo "x" >> notes.txt', "cd ..", "git status", "git log", "git branch -vv", "git remote -v", "git stash list",
  "git remote add mira https://github.com/mira/lumen.git", "git remote remove upstream", "git remote rename origin mine", "git branch -u upstream/main", "git branch --unset-upstream", "git branch -m renamed", "git branch b1",
  `git push -u origin ${b}`, `git push origin ${b}`, "git push --force", "git push --force-with-lease", `git push origin --delete ${b}`, "git stash", "git stash pop", "git stash apply", "git stash drop",
  ...["merge", "rebase", "cherry-pick", "revert"].flatMap((k) => ["--quit", "--abort", "--continue"].map((o) => `git ${k} ${o}`)), "git rebase --skip", "git cherry-pick --skip",
  "git reset", "git reset --hard", "git reset --soft HEAD~1", "git reset HEAD~1", "git reset --hard HEAD~1", "git restore .", "git restore --staged .", "git restore --source HEAD~1 notes.txt", "git checkout -- .", "git checkout main -- .", "git checkout HEAD~1 -- notes.txt", "git switch main", "git switch -", "git switch -c topic", "git switch --detach",
  "git add .", 'git commit -m "x"', 'git commit -am "x"', "git commit --amend --no-edit", 'git commit --allow-empty -m "e"', "git revert HEAD", "git revert HEAD~1 HEAD~2", "git cherry-pick upstream/main",
  "git merge upstream/main", "git merge --squash upstream/main", "git merge --no-ff upstream/main", "git rebase upstream/main", "git fetch", "git fetch --prune", "git fetch --all", "git pull", "git pull upstream main", "git pull --rebase upstream main",
  "gh repo sync you/lumen", "gh pr create --fill", "gh pr merge 1 --merge", "gh pr close 1", 'git add . && git commit -m "x"', 'git commit -am "x" && git push', "git fetch upstream && git rebase upstream/main", "git status; mkdir web"];
// Everything a command can change, apart from the clock and the reflog, with the names in order.
const sorted = (v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.keys(v).sort().map((k) => [k, sorted(v[k])]) : v);
const state = (w) => { const s = JSON.parse(snapshot(w)); delete s.clock; for (const r of Object.values(s.repos)) if (r.work) delete r.work.reflog; return JSON.stringify(sorted(s)); };
// The same without git's own list of what a stopped command still has to do.
const noOp = (w) => { const c = JSON.parse(JSON.stringify(w)); delete c.repos.laptop.work.op; return state(c); };
// A file in conflict as git wrote it, or one whole version of it: no words of your own.
const known = (was, e, text) => /^<{7} /m.test(text) || Object.values(e).some((id) => blobText(was.objects, id) === text);
// Files whose words are in no commit, and that the line takes away.
const lost = (was, w, line) => { const { index } = was.repos.laptop.work, a = was.repos.laptop.work.files, b = w.repos.laptop.work.files, head = filesAt(was.objects, headId(was.repos.laptop));
  return Object.keys(a).filter((p) => a[p] !== b[p] && !(/ --(ours|theirs) /.test(line) && index[p] && !index[p].id && known(was, index[p], a[p])) && !(Object.hasOwn(head, p) && blobText(was.objects, head[p]) === a[p])); };

test("describe tells the truth in random states", () => {
  let asked = 0, thrown = 0, part = 0, replaced = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const r = rng(seed), w = createWorld(WALK_SEED);
    for (let k = 0; k < 50; k++) {
      const i = nextInput(r, w, k);
      if (typeof i === "string") exec(w, i); else act(w, i);
      if (k % 5) continue;
      const laptop = w.repos.laptop, tries = TRIES(laptop.head.replace("refs/heads/", ""));
      for (let q = 0; q < 14; q++) {
        const own = q % 3 ? null : nextInput(r, w, 900 + k), line = typeof own === "string" ? own : r.pick(tries);
        const before = snapshot(w), says = describe(w, line);
        assert.equal(snapshot(w), before, `asking about ${line} changed the world`);
        if (says === null || line.endsWith(" undefined")) continue; // the walk can ask for a branch when none is left
        const copy = JSON.parse(JSON.stringify(w)), was = state(copy), res = exec(copy, line), changed = state(copy) !== was, now = copy.repos.laptop;
        const at = `seed ${seed}, after input ${k}: ${line} → ${says}`;
        asked++;
        if (/Changes nothing/.test(says) || (/Brings nothing/.test(says) && !/&&|;/.test(line))) assert.ok(!changed && res.code === 0, at);
        if (!changed && res.code === 0) assert.match(says, /Changes nothing|Brings nothing/, at);
        if (res.code !== 0 && !res.err.startsWith("sim.")) assert.match(says, /would stop: |would refuse|Stops at a conflict/, at);
        if (changed && res.code !== 0 && !/Stops at a conflict/.test(says) && noOp(copy) !== noOp(w)) { part++; assert.doesNotMatch(says, /^\S+( shell)? would /, at); }
        assert.doesNotMatch(says, /would stop: (git|gh|ls|help) /, at); // a reason, not advice
        assert.equal(says, says.trim(), at);
        if (/^git reset/.test(line)) assert.doesNotMatch(says, /Switches to/, at);
        if (/^git checkout .*-- |--squash/.test(line) && res.code === 0 && JSON.stringify(now.work.files) !== JSON.stringify(laptop.work.files)) assert.match(says, /in your folder|Throws away/, at);
        for (const [, verb, label] of says.matchAll(/(Makes|Moves|Removes) your label (\S+)\./g)) assert.deepEqual([!!laptop.refs[`refs/remotes/${label}`], !!now.refs[`refs/remotes/${label}`]], [verb !== "Makes", verb !== "Removes"], at);
        if (/goes back to how it was/.test(says)) assert.equal(headId(now), laptop.work.op.orig ?? laptop.work.op.seq?.orig ?? headId(laptop), at); // one pick alone never moved the branch
        assert.doesNotMatch(says, /undefined|null|\[object|:\.|\.\.|Changes what git/, at);
        const to = /[Ss]witches to (?!commit)(\S+)\./.exec(says)?.[1];
        if (to && to !== "it") assert.equal(now.head, `refs/heads/${to}`, at);
        const off = /Takes (\d+) commits? off (\S+)\./.exec(says);
        if (off) assert.ok(isAncestor(copy.objects, now.refs[`refs/heads/${off[2]}`], laptop.refs[`refs/heads/${off[2]}`]), at);
        if (/Your files stay/.test(says)) assert.deepEqual(now.work.files, laptop.work.files, at);
        const made = /Makes the branch (\S+?)( |\.$)(?!on)/.exec(says)?.[1];
        if (made) assert.ok(!laptop.refs[`refs/heads/${made}`] && now.refs[`refs/heads/${made}`], at);
        const on = /new commits? on (?!a detached)(\S+)\.$/.exec(says)?.[1];
        if (on) assert.equal(now.head, `refs/heads/${on}`, at);
        const over = Object.keys(w.repos).filter((k) => k !== "laptop" && Object.entries(w.repos[k].refs).some(([name, id]) => { const next = copy.repos[k].refs[name]; return next && !isAncestor(copy.objects, id, next); }));
        if (over.length) { over.forEach((k) => assert.ok(says.includes(` on ${k} with `), at)); replaced++; } else assert.doesNotMatch(says, /^Replaces \S+ on /, at);
        if (/^git (reset|restore|checkout|switch) /.test(line)) {
          const n = lost(w, copy, line).length;
          assert.equal(Number(/Throws away your changes in (\d+)/.exec(says)?.[1] ?? 0), n, at);
          if (n) thrown++;
        }
      }
    }
  }
  assert.ok(asked > 5000 && thrown > 50 && part > 20 && replaced > 20, `asked ${asked}, thrown ${thrown}, part ${part}, replaced ${replaced}`);
});
