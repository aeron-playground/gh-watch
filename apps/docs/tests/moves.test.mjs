import { test } from "node:test";
import assert from "node:assert/strict";
import "@gh-watch/git-sim/later";
import { exec, restore, snapshot } from "@gh-watch/git-sim/start";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { menuFor } from "../src/learn/choices.ts";
import { tapThing } from "../src/learn/html.ts";
import { dropCommand, realBranch } from "../src/learn/moves.ts";
import { SCENES } from "../src/learn/scenes.ts";
import { named, now, ownInputs, play, put, stepOf } from "../src/learn/runner.ts";

const nth = (id) => FIRST.steps.findIndex((s) => s.id === id);
const at = (id, ...lines) => { const p = play(FIRST, nth(id)); for (const l of lines) put(p, l); return p; };
const showMe = (p) => { for (const i of ownInputs(p)) put(p, i); return p; };
const drop = (p, what, onto, step = null) => dropCommand(now(p), step, what, onto);
const menu = (p, what) => menuFor(now(p), what).map((m) => m.command);
const edit = (path, text) => ({ type: "edit", path, text });
const tip = (p, name) => now(p).v.repos.find((r) => r.place === "laptop").labels.find((l) => l.name === name).id;

for (const lesson of [FIRST, CONFLICTS]) test(`${lesson.id}: the tap words of every step name a thing whose menu has the step's command`, () => {
  for (const [i, s] of lesson.steps.entries()) {
    if (!s.drag) continue;
    const n = now(play(lesson, i)), what = tapThing(s.drag, n.branch), all = menuFor(n, what, s);
    assert.ok(all.some((c) => !c.fill && c.command === named(s.command, n.branch)), `${s.id}: ${what} offers ${all.map((c) => c.command)}`);
  }
});

test("the menu of a staged file ends what git stopped, and never offers a commit that git would refuse", () => {
  const n = (id) => now(play(CONFLICTS, CONFLICTS.steps.findIndex((s) => s.id === id)));
  assert.deepEqual(menuFor(n("continue"), "staged:README.md")[0], { say: "Go on with the rebase", command: "git rebase --continue" });
  assert.deepEqual(menuFor(n("save"), "staged:README.md")[0], { say: "Save it as a commit", command: "git commit --no-edit" });
});

test("without a step that asks for words, the menu of a staged file lets you write them", () => {
  assert.deepEqual(menuFor(now(at("commit")), "staged:README.md")[0], { say: "Save it as a commit", command: 'git commit -m ""', fill: true });
});

for (const [i, s] of FIRST.steps.entries()) {
  if (s.drag) test(`the drag of step "${s.id}" gives the step's command`, () => {
    const p = play(FIRST, i), n = now(p), token = (t) => named(t, n.branch);
    if (s.edit) showMe(p);
    assert.equal(dropCommand(n, s, token(s.drag.what), token(s.drag.onto)), named(s.command, n.branch));
  });
}

test("dropping on the commit under a label is the same as dropping on the label", () => {
  const p = at("rebase");
  assert.equal(drop(p, "ref:laptop:fix-typo", `dot:${tip(p, "upstream/main")}`, stepOf(p)), "git rebase upstream/main");
});

test("a place dropped on a place makes, clones, names or fetches it", () => {
  assert.equal(drop(at("fork"), "repo:original", "place:fork"), "gh repo fork lumen-dev/lumen");
  assert.equal(drop(at("clone"), "repo:original", "place:fork"), null);
  assert.equal(drop(at("clone"), "repo:fork", "place:laptop"), "git clone https://github.com/you/lumen.git");
  assert.equal(drop(at("branch"), "repo:fork", "place:laptop"), "git fetch origin");
  assert.equal(drop(at("upstream"), "repo:original", "place:laptop"), "git remote add upstream https://github.com/lumen-dev/lumen.git");
  assert.equal(drop(at("branch"), "repo:original", "place:laptop"), "git fetch upstream");
  assert.equal(drop(at("branch", "git remote rename upstream theirs"), "repo:original", "place:laptop"), "git fetch theirs");
  assert.equal(drop(at("branch"), "repo:fork", "place:original"), null);
});

test("a branch dropped on the fork is pushed, in the way that fits", () => {
  const up = (p, b = "fix-typo") => drop(p, `ref:laptop:${b}`, "place:fork");
  assert.equal(up(at("push")), "git push -u origin fix-typo");
  assert.equal(up(at("push-again")), "git push");
  assert.equal(up(at("push-again"), "main"), "git push origin main"); // not the branch you are on
  assert.equal(up(at("rejected")), "git push --force-with-lease"); // laptop and fork went apart
  assert.equal(up(at("rejected", "git switch main")), "git push --force-with-lease origin fix-typo");
  assert.equal(up(at("push-again"), "origin/main"), null);
  assert.equal(up(at("clone")), null);
});

test("main is never pushed by force", () => {
  const p = at("push-main", "git reset --hard HEAD~1", 'git commit --allow-empty -m "Other"');
  assert.doesNotMatch(drop(p, "ref:laptop:main", "place:fork"), /force/);
  for (const what of ["ref:laptop:main", "ref:laptop:origin/main"]) assert.doesNotMatch(menu(p, what).join("\n"), /force/);
});

test("a branch dropped on a commit moves, and one dropped on yours is merged", () => {
  const p = at("rebase"), own = "ref:laptop:fix-typo", older = tip(p, "main");
  assert.equal(drop(p, own, "label:upstream/main"), "git rebase upstream/main");
  assert.equal(drop(p, own, "label:fix-typo"), null);
  assert.equal(drop(p, own, "label:main"), "git reset --hard main");
  assert.equal(drop(p, own, `dot:${older}`), "git reset --hard main");
  put(p, "touch notes.txt");
  assert.equal(drop(p, own, "label:main"), "git reset --hard main"); // git leaves a new file alone
  put(p, edit("README.md", "mine\n"));
  assert.equal(drop(p, own, "label:main"), "git reset main"); // keeps the change that is not saved
  assert.equal(drop(p, "ref:laptop:upstream/main", "label:fix-typo"), "git merge upstream/main");
  assert.equal(drop(p, "ref:laptop:main", "label:fix-typo"), null); // already inside
  assert.equal(drop(p, "ref:laptop:main", "label:upstream/main"), null); // you are on neither
});

test("a commit dropped on yours is copied, unless you have it or it is a merge", () => {
  const p = at("rebase"), theirs = tip(p, "upstream/main"), own = tip(p, "fix-typo");
  assert.equal(drop(p, `commit:${theirs}`, `dot:${own}`), `git cherry-pick ${theirs.slice(0, 7)}`);
  assert.equal(drop(p, `commit:${theirs}`, "label:fix-typo"), `git cherry-pick ${theirs.slice(0, 7)}`);
  assert.equal(drop(p, `commit:${tip(p, "main")}`, `dot:${own}`), null);
  const q = at("pull", "git fetch upstream");
  assert.equal(drop(q, `commit:${tip(q, "upstream/main")}`, "label:main"), null);
});

test("files go to Staged, back, and into the next commit", () => {
  const p = at("stage");
  assert.equal(drop(p, "file:README.md", "staged"), "git add README.md");
  put(p, "git add README.md");
  assert.equal(drop(p, "staged:README.md", "changed"), "git restore --staged README.md");
  assert.equal(drop(p, "staged:README.md", "next"), 'git commit -m "Update README.md"');
  assert.equal(drop(p, "staged:README.md", "next", FIRST.steps[nth("commit")]), 'git commit -m "Fix typo in README"');
  put(p, "touch notes.txt");
  assert.equal(drop(p, "file:notes.txt", "staged"), "git add notes.txt");
  put(p, "git add notes.txt");
  assert.equal(drop(p, "staged:README.md", "next"), 'git commit -m "Update 2 files"');
});

test("a file with conflict marks inside cannot be staged by a drag", () => {
  const p = at("stage", 'git commit -am "Mine"', "git switch -c other main", 'echo "Something else" > README.md', 'git commit -am "Theirs"', "git rebase fix-typo");
  assert.equal(drop(p, "file:README.md", "staged"), null);
  assert.ok(!menu(p, "file:README.md").includes("git add README.md"));
  put(p, edit("README.md", "Both\n"));
  assert.equal(drop(p, "file:README.md", "staged"), "git add README.md");
  put(p, "git add README.md");
  assert.equal(drop(p, "staged:README.md", "next"), "git rebase --continue");
});

test("a branch on the fork becomes a pull request, once, and never from main", () => {
  const pr = (p, b = "fix-typo") => drop(p, `ref:fork:${b}`, "place:original");
  assert.equal(pr(at("pr")), "gh pr create --fill");
  assert.equal(pr(at("push-again")), null); // there is one already
  assert.equal(pr(at("pr"), "main"), null);
  assert.equal(pr(at("pr", "git switch main")), null); // gh takes the branch you are on
});

test("the menu of the branch you are on never offers to delete it", () => {
  for (let i = nth("branch"); i < FIRST.steps.length; i++) {
    const p = play(FIRST, i), n = now(p), here = n.v.repos.find((r) => r.place === "laptop").head.branch;
    assert.ok(!menu(p, `ref:laptop:${here}`).some((c) => c.includes("branch -d")));
  }
  assert.ok(menu(at("cleanup"), "ref:laptop:fix-typo").includes("git branch -d fix-typo"));
  assert.ok(!menu(at("rebase"), "ref:laptop:main").some((c) => c.includes("branch -d")), "and never to delete main");
});

test("the menu of a place offers what a drag of it would do", () => {
  assert.deepEqual(menu(at("fork"), "repo:original"), ["gh repo fork lumen-dev/lumen"]);
  assert.deepEqual(menu(at("fetch"), "repo:original"), ["git fetch upstream"]);
  assert.deepEqual(menu(at("clone"), "repo:fork"), ["git clone https://github.com/you/lumen.git"]);
  assert.ok(menu(at("pr"), "ref:fork:fix-typo").includes("gh pr create --fill"));
});

test("in a step, the menu of a label pushes in the step's own way", () => {
  const p = at("rejected");
  assert.equal(menuFor(now(p), "ref:laptop:fix-typo", stepOf(p))[0].command, "git push");
});

// Every world of the lesson, and a few that a learner makes by accident.
const WORLDS = [
  ...FIRST.steps.flatMap((s, i) => [[`${s.id}, begun`, () => play(FIRST, i)], [`${s.id}, done`, () => showMe(play(FIRST, i))]]),
  ["not in the folder", () => at("branch", "cd ~")],
  ["on a commit", () => at("rebase", "git switch --detach HEAD~1")],
  ["a stopped rebase", () => at("stage", 'git commit -am "Mine"', "git switch -c other main", 'echo "x" > README.md', 'git commit -am "Theirs"', "git rebase fix-typo")],
  ["a stopped merge", () => at("stage", 'git commit -am "Mine"', "git switch -c other main", 'echo "x" > README.md', 'git commit -am "Theirs"', "git merge fix-typo")],
  ["many kinds of files", () => at("branch", "touch notes.txt new.txt", "git add new.txt", 'echo "x" >> README.md', "git add README.md", 'echo "y" >> README.md', "rm src/server.js", "git rm src/router.js")],
  ["a branch that follows another name", () => at("push", "git push -u origin fix-typo:other-name")],
];
for (const [name, make] of WORLDS) test(`no drop and no menu gives a line the simulator does not know: ${name}`, () => {
  const p = make(), n = now(p), start = snapshot(p.world), laptop = n.v.repos.find((r) => r.place === "laptop");
  const things = n.v.repos.flatMap((r) => [`repo:${r.place}`, ...r.labels.map((l) => `ref:${r.place}:${l.name}`)]);
  for (const c of laptop?.commits ?? []) things.push(`commit:${c.id}`);
  for (const f of laptop?.files ?? []) if (f.x + f.y !== "  ") things.push(`file:${f.path}`, `staged:${f.path}`);
  const spots = ["place:original", "place:fork", "place:laptop", "staged", "changed", "next", ...(laptop?.commits ?? []).map((c) => `dot:${c.id}`), ...(laptop?.labels ?? []).map((l) => `label:${l.name}`)];
  const lines = new Set(things.flatMap((what) => [...spots.flatMap((onto) => [null, stepOf(p)].map((s) => dropCommand(n, s, what, onto))), ...menuFor(n, what).map((m) => m.command)]).filter(Boolean));
  for (const line of lines) {
    const r = exec(p.world, line), said = r.lines.map((l) => l.spans.map((s) => s.text).join("")).join("\n");
    restore(p.world, start);
    assert.ok(!r.err?.startsWith("sim."), `${line}\n${said}`);
    assert.doesNotMatch(said, /^usage:|pathspec .* did not match|unknown (option|switch)/m, line);
  }
  assert.equal(snapshot(p.world), start);
});

test("a remote label knows the real branch, and how far it went on", () => {
  const scene = (id, ...lines) => { const p = play(SCENES.find((s) => s.scene === id), 0); for (const l of lines) put(p, l); return (label) => realBranch(now(p), label); };
  const push = (n) => ({ type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: `Add ${n}`, files: { [`${n}.md`]: `${n}\n` } });
  const cloned = scene("cloned");
  assert.deepEqual(cloned("origin/main"), { place: "fork", name: "main", say: "Your fork has nothing newer." });
  assert.deepEqual(cloned("upstream/main"), { place: "original", name: "main", say: "The original has nothing newer." });
  assert.equal(scene("cloned", push("one"))("upstream/main").say, "The original has 1 newer commit.");
  assert.equal(scene("cloned", push("one"), push("two"))("upstream/main").say, "The original has 2 newer commits.");
  assert.equal(scene("cloned", push("one"), "git fetch upstream")("upstream/main").say, "The original has nothing newer.");
  assert.equal(scene("cloned", push("one"), push("two"), "gh repo sync you/lumen")("origin/main").say, "Your fork has 2 newer commits.");
  assert.equal(cloned("main"), null);
  assert.equal(cloned("nope/main"), null);
});

test("a remote label says when its branch went back, or is gone", () => {
  const p = play(SCENES.find((s) => s.scene === "pr"), 0), refs = p.world.repos["you/lumen"].refs, [ref] = Object.keys(refs).filter((r) => r !== "refs/heads/main" && !r.endsWith("/HEAD")), label = `origin/${ref.slice(11)}`;
  assert.equal(realBranch(now(p), label).say, "Your fork has nothing newer.");
  refs[ref] = refs["refs/heads/main"];
  assert.equal(realBranch(now(p), label).say, "Your fork went back to an older commit.");
  delete refs[ref];
  assert.equal(realBranch(now(p), label).say, "That branch is gone from your fork.");
});

test("after a forced sync, a remote label knows if the fork only went back, or has other commits", () => {
  const p = play(SCENES.find((s) => s.scene === "cloned"), 0), say = () => realBranch(now(p), "origin/main").say;
  put(p, "git commit --allow-empty -m mine");
  put(p, "git push origin main");
  put(p, "gh repo sync you/lumen --force");
  assert.equal(say(), "Your fork went back to an older commit.");
  put(p, { type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "Add one", files: { "one.md": "one\n" } });
  put(p, "gh repo sync you/lumen --force");
  assert.equal(say(), "The real branch has other commits now.");
});

test("a remote label finds its place by the address, so a renamed remote still works", () => {
  const p = play(SCENES.find((s) => s.scene === "cloned"), 0);
  put(p, "git remote rename origin mine");
  assert.deepEqual(realBranch(now(p), "mine/main"), { place: "fork", name: "main", say: "Your fork has nothing newer." });
});
