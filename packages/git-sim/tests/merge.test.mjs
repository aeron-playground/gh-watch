import { test } from "node:test";
import assert from "node:assert/strict";
import { exec, resolve, snapshot } from "./helpers/sim.mjs";
import { world, take } from "./helpers/parity.mjs";
import { typo, port, port2, guide, c, clash } from "./helpers/steps.mjs";

const ops = (r) => r.events.filter((e) => e.type === "conflict" || e.type === "op" || e.type === "merge");
const act = (w, input) => { const a = input(w); return import("./helpers/sim.mjs").then((s) => s.act(w, a)); };

test("a conflict is announced with the files and the started operation", () => {
  const w = world(clash); const r = exec(w, "git merge fix"); assert.equal(r.code, 1); assert.equal(r.err, "merge.conflict");
  assert.deepEqual(r.events.filter((e) => e.type === "conflict" || e.type === "op"),
    [{ type: "conflict", repo: "laptop", paths: ["README.md"] }, { type: "op", repo: "laptop", kind: "merge", state: "start" }]);
  assert.equal(w.repos.laptop.work.op.kind, "merge"); assert.deepEqual(exec(w, "git merge --abort").events[0], { type: "op", repo: "laptop", kind: "merge", state: "abort" });
});
test("a merge says whether it was a fast-forward", () => {
  const w = world(["git switch -c fix", typo, c("Fix a typo"), "git switch main"]); const fix = resolve(w, "fix");
  assert.deepEqual(exec(w, "git merge fix").events.find((e) => e.type === "merge"), { type: "merge", repo: "laptop", id: fix, fast: true });
  exec(w, "git reset --hard HEAD~1"); assert.equal(exec(w, "git merge --no-ff fix").events.find((e) => e.type === "merge").fast, false);
});
test("merges the simulator cannot follow say so and change nothing", () => {
  const w = world(["git branch a", "git branch b"]); assert.equal(exec(w, "git merge a b").err, "sim.not-supported");
  const x = world(["git switch -c a", port, c("A"), "git switch -c b main", guide, c("B"), "git merge a", "git switch a", "git merge b~1", port2, c("A2"), "git switch b", typo, c("B2")]);
  const before = snapshot(x); assert.equal(exec(x, "git merge a").err, "sim.not-supported"); x.clock -= 60; assert.equal(snapshot(x), before);
});
test("the commit that finishes a merge says the merge is done", async () => {
  const w = world([...clash, "git merge fix"]); const fix = resolve(w, "fix");
  assert.equal(exec(w, "git commit -m early").err, "commit.unmerged");
  await act(w, take("README.md", "theirs")); exec(w, "git add README.md");
  const r = exec(w, "git commit");
  assert.equal(r.code, 0);
  assert.deepEqual(ops(r), [{ type: "merge", repo: "laptop", id: fix, fast: false }, { type: "op", repo: "laptop", kind: "merge", state: "done" }]);
  assert.equal(w.repos.laptop.work.op, undefined);
  assert.equal(r.events[0].type, "commit");
});
test("walking away from a merge says the merge was dropped", async () => {
  const w = world([...clash, "git merge fix"]);
  assert.equal(exec(w, "git switch fix").err, "switch.in-progress");
  assert.equal(exec(w, "git checkout fix").err, "switch.unmerged");
  await act(w, take("README.md", "ours")); exec(w, "git add .");
  assert.deepEqual(ops(exec(w, "git checkout fix")), [{ type: "op", repo: "laptop", kind: "merge", state: "quit" }]);
  assert.equal(w.repos.laptop.work.op, undefined);
  const x = world([...clash, "git merge fix"]);
  assert.deepEqual(ops(exec(x, "git reset --hard")), [{ type: "op", repo: "laptop", kind: "merge", state: "abort" }]);
  const y = world([...clash, "git merge fix"]);
  assert.deepEqual(ops(exec(y, "git reset")), [{ type: "op", repo: "laptop", kind: "merge", state: "quit" }]);
  const z = world([...clash, "git merge fix"]);
  assert.deepEqual(ops(exec(z, "git merge --quit")), [{ type: "op", repo: "laptop", kind: "merge", state: "quit" }]);
  assert.deepEqual(ops(exec(z, "git merge --quit")), []);
});
test("a squash that hits a conflict starts no operation", () => {
  const w = world(clash); const r = exec(w, "git merge --squash fix");
  assert.equal(r.err, "merge.conflict");
  assert.deepEqual(ops(r), [{ type: "conflict", repo: "laptop", paths: ["README.md"] }]);
  assert.equal(w.repos.laptop.work.op, undefined);
});
test("a merge that is blocked changes nothing", () => {
  const w = world(["git switch -c fix", typo, c("Fix a typo"), "git switch main", port, c("Change the port"), sub2]);
  const before = snapshot(w); const r = exec(w, "git merge fix");
  assert.equal(r.err, "merge.failed"); assert.equal(r.code, 2); assert.deepEqual(r.events, []);
  w.clock -= 60; assert.equal(snapshot(w), before);
});
function sub2(w) { return { type: "edit", path: "README.md", text: w.repos.laptop.work.files["README.md"].replace("Lumne", "Lumen") }; }
