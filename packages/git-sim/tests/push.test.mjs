import { test } from "node:test";
import assert from "node:assert/strict";
import { exec, snapshot } from "./helpers/sim.mjs";
import { world } from "./helpers/parity.mjs";
import { CLONED, text } from "./helpers/seed.mjs";
import { c, port, typo } from "./helpers/steps.mjs";

const same = (w, before) => assert.equal(snapshot(w).replace(/"clock":\d+/, ""), before.replace(/"clock":\d+/, ""));

test("pushing to the original project is refused with GitHub's 403", () => {
  const w = world(["git switch -c fix", typo, c("Fix a typo")], CLONED), before = snapshot(w);
  const r = exec(w, "git push upstream fix");
  assert.equal(r.code, 128);
  assert.equal(text(r), "remote: Permission to lumen-dev/lumen.git denied to you.\nfatal: unable to access 'https://github.com/lumen-dev/lumen.git/': The requested URL returned error: 403");
  assert.deepEqual(r.events.at(-1), { type: "rejected", repo: "laptop", to: "lumen-dev/lumen", refs: ["refs/heads/fix"], reason: "no-rights" });
  same(w, before);
});

test("a new branch on your fork gets GitHub's pull request link, before the To line", () => {
  const w = world(["git switch -c fix", typo, c("Fix a typo")], CLONED);
  const lines = text(exec(w, "git push -u origin fix")).split("\n");
  assert.deepEqual(lines.slice(0, 5), ["remote: ", "remote: Create a pull request for 'fix' on GitHub by visiting:",
    "remote:      https://github.com/you/lumen/pull/new/fix", "remote: ", "To https://github.com/you/lumen.git"]);
  exec(w, port); exec(w, c("Port"));
  assert.doesNotMatch(text(exec(w, "git push")), /remote:/);
});

test("a push sends one transfer with only the commits the fork lacked", () => {
  const w = world(["git switch -c fix", typo, c("Fix a typo"), port, c("Port")], CLONED);
  const r = exec(w, "git push -u origin fix");
  const t = r.events.filter((e) => e.type === "transfer");
  assert.equal(t.length, 1); assert.equal(t[0].from, "laptop"); assert.equal(t[0].to, "you/lumen"); assert.equal(t[0].ids.length, 2);
  assert.deepEqual(w.objects[t[0].ids[1]].parents, [t[0].ids[0]]);
  assert.equal(r.events.filter((e) => e.type === "commit").length, 0);
});

test("a refused push sends a rejected event and moves nothing", () => {
  const w = world(["git switch -c fix", typo, c("Fix a typo"), "git push -u origin fix", "git commit --amend -m 'Fix it'"], CLONED), before = snapshot(w);
  const r = exec(w, "git push");
  assert.equal(r.code, 1);
  assert.deepEqual(r.events, [{ type: "rejected", repo: "laptop", to: "you/lumen", refs: ["refs/heads/fix"], reason: "non-fast-forward" }]);
  same(w, before);
});

test("push forms the simulator does not have say so", () => {
  const w = world(["git switch -c fix"], CLONED);
  for (const line of ["git push --tags", "git push --all", "git push origin 'refs/heads/*:refs/heads/*'", "git push --mirror"]) {
    assert.equal(exec(w, line).err?.startsWith("sim."), true, line);
  }
});
