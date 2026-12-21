import { test } from "node:test";
import assert from "node:assert/strict";
import { aheadBehind, createWorld, exec, snapshot, trackOf } from "./helpers/sim.mjs";
import { world } from "./helpers/parity.mjs";
import { CLONED, SEED, text } from "./helpers/seed.mjs";
import { c, port, tiny } from "./helpers/steps.mjs";

test("trackOf names the label a branch follows", () => {
  const w = createWorld(CLONED), l = w.repos.laptop;
  assert.deepEqual(trackOf(l, "main"), { remote: "origin", label: "refs/remotes/origin/main" });
  assert.equal(trackOf(l, "nope"), null);
  assert.equal(trackOf(createWorld(SEED).repos.laptop, "main"), null);
});

test("aheadBehind counts the commits only one side has", () => {
  const w = world(["git reset --hard HEAD~1", tiny, c("Say tiny"), port, c("Port")], CLONED), l = w.repos.laptop;
  assert.deepEqual(aheadBehind(w.objects, l.refs["refs/heads/main"], l.refs["refs/remotes/origin/main"]), { ahead: 2, behind: 1 });
});

test("git remote add with the wrong number of words gets a note, not git's usage text", () => {
  for (const line of ["git remote add", "git remote add mine", "git remote add a b c"]) {
    const w = createWorld(CLONED), before = snapshot(w), r = exec(w, line);
    assert.equal(r.err, "sim.not-supported", line); assert.match(text(r), /git remote add upstream https/, line);
    w.clock -= 60; assert.equal(snapshot(w), before, line);
  }
});

test("rebase and merge with no word say which label to name", () => {
  const w = createWorld(CLONED);
  assert.match(text(exec(w, "git rebase")), /git rebase origin\/main/);
  assert.match(text(exec(w, "git merge")), /git merge origin\/main/);
});

test("removing a remote forgets what followed it, and renaming carries it over", () => {
  const w = world(["git remote rename origin fork"], CLONED), l = w.repos.laptop;
  assert.deepEqual(l.track, { main: { remote: "fork", merge: "refs/heads/main" } });
  assert.deepEqual(l.sym["refs/remotes/fork/HEAD"], "refs/remotes/fork/main");
  exec(w, "git remote remove fork");
  assert.deepEqual(l.track, {}); assert.equal(Object.keys(l.refs).filter((r) => r.startsWith("refs/remotes/fork/")).length, 0);
});
