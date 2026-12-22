import { test } from "node:test";
import assert from "node:assert/strict";
import "@gh-watch/git-sim/later";
import { LUMEN } from "../src/learn/lessons/lumen.ts";
import { chapterStart, next, now, offPath, ownInputs, play, put, restart } from "../src/learn/runner.ts";

const laptop = (n) => n.v.repos.find((r) => r.place === "laptop");
const files = (n) => laptop(n).files.map((f) => f.path);
const inside = { ok: (n) => n.v.cwd.endsWith("/lumen"), say: "You left the folder." };
// Three small steps on a cloned project: a branch, a file, a commit after a teammate's push.
const TOY = {
  id: "toy", version: 1, title: "Toy", chapters: ["One", "Two"], scenario: { ...LUMEN, start: "cloned" },
  steps: [
    { id: "a", chapter: 0, title: "Branch", text: "On {branch}.", command: "git switch -c {branch}", needs: [inside], goal: (n) => laptop(n).head.branch !== "main", after: "Done." },
    { id: "b", chapter: 0, title: "File", text: "", command: "touch a.txt", needs: [inside], goal: (n) => files(n).includes("a.txt"), after: "" },
    { id: "c", chapter: 1, title: "Commit", text: "", command: 'git add a.txt && git commit -m "Add a"',
      before: () => [{ type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "News", files: { "docs/setup.md": "New\n" } }],
      needs: [inside, { ok: (n) => files(n).includes("a.txt"), say: "The file is gone." }], goal: (n) => laptop(n).commits.length === 4, after: "" },
  ],
};
const line = (p, text) => put(p, text);

test("a goal that is true is a win, and an unmet need stops it", () => {
  const p = play(TOY);
  assert.equal(p.won, null);
  line(p, "cd ~");
  assert.equal(offPath(p), "You left the folder.");
  line(p, "cd lumen");
  assert.equal(offPath(p), null);
  const r = line(p, "git switch -c mine");
  assert.equal(r.code, 0);
  assert.notEqual(p.won, null);
  assert.equal(p.already, false);
  assert.deepEqual(now(p).ran.map((x) => x.line), ["cd ~", "cd lumen", "git switch -c mine"]);
});

test("restart goes back to where the step began", () => {
  const p = play(TOY, 1), before = JSON.stringify(now(p).v);
  line(p, "git switch main && git branch -D fix-typo && cd ~");
  assert.notEqual(JSON.stringify(now(p).v), before);
  restart(p);
  assert.equal(JSON.stringify(now(p).v), before);
  assert.deepEqual(p.ran, []);
  assert.equal(p.won, null);
});

test("next goes on in the learner's own world", () => {
  const p = play(TOY);
  line(p, "git switch -c mine");
  line(p, "echo hi > extra.txt");
  assert.equal(next(p), "ok");
  assert.equal(p.step, 1);
  assert.ok(files(now(p)).includes("extra.txt"));
});

test("next puts the world back when the step was won and then broken", () => {
  const p = play(TOY, 1);
  line(p, "touch a.txt");
  line(p, "rm a.txt");
  assert.equal(next(p), "put-back");
  assert.equal(p.step, 2);
  assert.equal(offPath(p), null);
  assert.ok(files(now(p)).includes("a.txt"));
});

test("next replays the lesson when even that is not enough", () => {
  const p = play(TOY, 1);
  line(p, "touch a.txt");
  p.won = p.won.replace("a.txt", "b.txt"); // a win the next step cannot use
  line(p, "rm a.txt");
  assert.equal(next(p), "replayed");
  assert.equal(p.step, 2);
  assert.equal(offPath(p), null);
});

test("next puts the world back when the next step's own command would fail there", () => {
  const spare = (n) => laptop(n).labels.find((l) => l.name === "spare")?.id;
  const lesson = { ...TOY, steps: [TOY.steps[0], { id: "s", chapter: 1, title: "Spare", text: "", command: "git branch spare", needs: [], goal: (n) => spare(n) === laptop(n).head.id, after: "" }] };
  const p = play(lesson);
  line(p, "git switch -c mine");
  line(p, "git branch spare HEAD~1"); // now "git branch spare" says it exists
  assert.equal(next(p), "put-back");
  assert.equal(spare(now(p)), undefined);
  for (const i of ownInputs(p)) put(p, i);
  assert.notEqual(p.won, null);
});

test("next before a win, or after the last step, changes nothing", () => {
  const p = play(TOY);
  next(p);
  assert.equal(p.step, 0);
  const q = play(TOY, 2);
  for (const i of ownInputs(q)) put(q, i);
  next(q);
  assert.equal(q.step, 2);
});

test("play begins at any step, with its events done once", () => {
  const p = play(TOY, 2), v = now(p).v;
  assert.equal(p.step, 2);
  assert.equal(offPath(p), null);
  assert.equal(v.repos.find((r) => r.place === "original").commits.length, 4);
  assert.equal(chapterStart(TOY, 1), 2);
});

test("a step whose goal is already true begins as won", () => {
  const p = play(TOY);
  line(p, "git switch -c mine && touch a.txt");
  next(p);
  assert.equal(p.already, true);
  assert.notEqual(p.won, null);
});

test("the branch name follows the learner", () => {
  const p = play(TOY);
  assert.deepEqual(ownInputs(p), ["git switch -c fix-typo"]);
  line(p, "git switch -c my-fix");
  assert.equal(now(p).branch, "my-fix");
  line(p, "git switch main");
  assert.equal(now(p).branch, "my-fix");
});

const SETUP = ["git switch -c mine", { type: "edit", path: "a.txt", text: "one\n" }, "git add a.txt", 'git commit -m "Add a"'];
const READY = { ...TOY, id: "ready", setup: SETUP, steps: [{ ...TOY.steps[1], id: "more", command: "touch b.txt", goal: (n) => files(n).includes("b.txt") }] };

test("a lesson can begin with work already done, and restart keeps it", () => {
  const p = play(READY);
  assert.equal(now(p).branch, "mine");
  assert.deepEqual([p.won, p.ran, p.news], [null, [], []]);
  line(p, "git switch main && git branch -D mine");
  restart(p);
  assert.equal(laptop(now(p)).head.branch, "mine");
  assert.ok(files(now(p)).includes("a.txt"));
});

test("a setup may stop at a conflict, but no other line of it may fail", () => {
  const clash = (path) => [{ type: "edit", path, text: "x\n" }, "git commit -am X", { type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "Y", files: { [path]: "y\n" } }, "git fetch upstream", "git rebase upstream/main"];
  const p = play({ ...READY, setup: ["git switch -c mine", ...clash("README.md")] });
  assert.deepEqual(laptop(now(p)).op, { kind: "rebase", paths: ["README.md"] });
  assert.throws(() => play({ ...READY, setup: ["git switch -c mine", "git switch nope"] }), /line 2 of the setup of ready/);
});

test("a step without a command can say how it is done", () => {
  const p = play({ ...READY, steps: [{ ...READY.steps[0], command: undefined, fix: (n) => [{ type: "edit", path: "b.txt", text: `${n.branch}\n` }] }] });
  assert.deepEqual(ownInputs(p), [{ type: "edit", path: "b.txt", text: "mine\n" }]);
  put(p, ownInputs(p)[0]);
  assert.notEqual(p.won, null);
});
