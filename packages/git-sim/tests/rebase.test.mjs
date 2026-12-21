import { test } from "node:test";
import assert from "node:assert/strict";
import { exec, resolve, isAncestor } from "./helpers/sim.mjs";
import { world } from "./helpers/parity.mjs";
import { typo, guide, port, c, clash } from "./helpers/steps.mjs";

const two = ["git switch -c fix", typo, c("Fix a typo"), guide, c("Rename the guide"), "git switch main", port, c("Change the port"), "git switch fix"];
const stuck = [...clash, "git switch fix", guide, c("Rename the guide")];

test("a rebase says which commits were copied, in order", () => {
  const w = world(two); const old = [resolve(w, "fix~1"), resolve(w, "fix")]; const r = exec(w, "git rebase main");
  assert.deepEqual(r.events.find((e) => e.type === "copy").pairs, [[old[0], resolve(w, "fix~1")], [old[1], resolve(w, "fix")]]);
  assert.ok(isAncestor(w.objects, resolve(w, "main"), resolve(w, "fix")));
});
test("interactive rebase is not there yet", () => assert.equal(exec(world(two), "git rebase -i main").err, "sim.not-yet"));
test("a stopped rebase reports the conflict and how far it is", () => {
  const w = world(stuck); const r = exec(w, "git rebase main"); assert.equal(r.err, "rebase.conflict"); assert.equal(w.repos.laptop.work.op.kind, "rebase");
  assert.deepEqual(r.events.filter((e) => e.type === "op"), [{ type: "op", repo: "laptop", kind: "rebase", state: "start" }]);
});
