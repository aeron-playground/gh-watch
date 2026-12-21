import { test } from "node:test";
import assert from "node:assert/strict";
import { exec, resolve, headId, patchKey, ctxOf, snapshot } from "./helpers/sim.mjs";
import { world } from "./helpers/parity.mjs";
import { typo, port, guide, tinyAfterTypo, c, clash } from "./helpers/steps.mjs";

const three = ["git switch -c fix", typo, c("Fix a typo"), port, c("Change the port"), guide, c("Rename the guide"), "git switch main"];
const ops = (r) => r.events.filter((e) => e.type === "conflict" || e.type === "op" || e.type === "copy");

test("a pick says which commit was copied", () => {
  const w = world(three); const from = resolve(w, "fix~2"); const r = exec(w, "git cherry-pick fix~2");
  assert.deepEqual(r.events.find((e) => e.type === "copy"), { type: "copy", repo: "laptop", pairs: [[from, headId(w.repos.laptop)]] });
});
test("the same change has the same key, wherever it sits", () => {
  const w = world(three); exec(w, "git cherry-pick fix~2");
  assert.equal(patchKey(ctxOf(w), resolve(w, "HEAD")), patchKey(ctxOf(w), resolve(w, "fix~2")));
  assert.notEqual(patchKey(ctxOf(w), resolve(w, "fix~1")), patchKey(ctxOf(w), resolve(w, "fix~2")));
});
test("a pick that stops says so, and --abort says it ended", () => {
  const w = world(clash); const r = exec(w, "git cherry-pick fix");
  assert.equal(r.code, 1); assert.equal(r.err, "pick.conflict");
  assert.deepEqual(ops(r), [{ type: "conflict", repo: "laptop", paths: ["README.md"] }, { type: "op", repo: "laptop", kind: "cherry-pick", state: "start" }]);
  assert.equal(w.repos.laptop.work.op.kind, "cherry-pick");
  assert.deepEqual(exec(w, "git cherry-pick --abort").events[0], { type: "op", repo: "laptop", kind: "cherry-pick", state: "abort" });
  assert.equal(w.repos.laptop.work.op, undefined);
});
test("a revert that stops is its own kind of operation, and either --abort ends it", () => {
  const w = world([typo, c("Fix a typo"), tinyAfterTypo, c("Say tiny")]); const r = exec(w, "git revert HEAD~1");
  assert.equal(r.err, "pick.conflict");
  assert.deepEqual(ops(r), [{ type: "conflict", repo: "laptop", paths: ["README.md"] }, { type: "op", repo: "laptop", kind: "revert", state: "start" }]);
  // Real git lets "git cherry-pick --abort" end a stopped revert too.
  assert.deepEqual(exec(w, "git cherry-pick --abort").events[0], { type: "op", repo: "laptop", kind: "revert", state: "abort" });
  assert.equal(exec(w, "git revert --abort").code, 128);
});
test("a range is refused and changes nothing", () => {
  const w = world(three); const before = snapshot(w);
  assert.equal(exec(w, "git cherry-pick main..fix").err, "sim.not-supported"); w.clock -= 60; assert.equal(snapshot(w), before);
});

// Git would hold the waiting pick and the stopped revert at once, and its status names only the pick.
test("a revert that would stop while a cherry-pick waits is refused, and nothing changes", () => {
  const w = world(["git switch -c fix", typo, c("Fix a typo"), port, c("Change the port"), "git switch main", "git merge fix", tinyAfterTypo, c("Say tiny"), "git cherry-pick fix"]);
  const repos = () => JSON.stringify(w.repos), was = repos(); // the clock still ticks on a refusal
  for (const line of ["git revert fix~1", "git revert fix~1 fix"]) {
    const r = exec(w, line);
    assert.equal(r.err, "sim.not-supported", line);
    assert.match(r.lines.map((l) => l.spans.map((s) => s.text).join("")).join("\n"), /git cherry-pick --continue/, line);
    assert.equal(repos(), was, line);
  }
  assert.equal(exec(w, "git revert fix").code ?? 0, 0); // a revert that commits clears the waiting pick, as in git
});
