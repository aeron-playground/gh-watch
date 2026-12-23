import { test } from "node:test";
import assert from "node:assert/strict";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { changedPlace } from "../src/learn/reveal.ts";
import { ownInputs, stepOf } from "../src/learn/runner.ts";
import { createStore } from "../src/learn/store.ts";
import { PLACES } from "./helpers/places.ts";

const more = async () => { await import("@gh-watch/git-sim/later"); return import("@gh-watch/git-sim/help"); };
const words = (spot) => spot && spot.place + (spot.under ? " under" : "");
// Takes the lesson with Show me, and collects what each step changed.
async function walk(lesson) {
  const s = await createStore(lesson, null, more), got = {};
  let last = null;
  s.on((c) => { if (c.how === "run") last = changedPlace(c); });
  for (const step of lesson.steps) {
    last = null;
    for (const i of ownInputs(s.play)) { if (typeof i === "string") await s.run(i); else s.act(i); }
    assert.equal(stepOf(s.play).id, step.id);
    got[step.id] = words(last);
    await s.next();
  }
  return got;
}
const after = async (...lines) => {
  const s = await createStore(FIRST, null, more);
  let got = null;
  s.on((c) => { if (c.how === "run") got = changedPlace(c); });
  for (const line of ["gh repo fork lumen-dev/lumen --clone", "cd lumen", ...lines]) await s.run(line);
  return words(got);
};

for (const lesson of [FIRST, CONFLICTS]) test(`each step of ${lesson.id} changes the place that its words talk about`, async () => {
  assert.deepEqual(await walk(lesson), PLACES[lesson.id]);
});

test("what other people do moves nothing", async () => {
  const s = await createStore(FIRST, null, more), got = [];
  await s.run("gh repo fork lumen-dev/lumen --clone && cd lumen");
  s.on((c) => got.push(changedPlace(c)));
  s.act({ type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "Add a note", files: { "note.md": "Hi\n" } });
  assert.deepEqual(got, [null]);
});

test("a deleted branch on GitHub shows the fork, not the laptop's note of it", async () => {
  assert.equal(await after("git switch -c x", "git push -u origin x", "git push origin --delete x"), "fork");
});

test("a command that only prints changes no place", async () => {
  for (const line of ["git status", "git log --oneline", "git sttaus", "git push nowhere", "ls"]) assert.equal(await after(line), null, line);
});

test("a changed or stashed file is in the files", async () => {
  assert.equal(await after('echo "x" > a.txt'), "laptop under");
  assert.equal(await after('echo "x" >> README.md', "git stash"), "laptop under");
  assert.equal(await after("git switch -c y"), "laptop");
  assert.equal(await after("git remote add me https://github.com/you/lumen.git"), "fork", "the new name is written at the fork");
});
