import { test } from "node:test";
import assert from "node:assert/strict";
import { act, exec } from "./helpers/sim.mjs";
import { fresh } from "./helpers/seed.mjs";

test("a branch name with other letters is a simulator limit, not a git error", () => {
  const r = exec(fresh(), "git branch fix#1"); assert.equal(r.err, "sim.bad-branch-name"); assert.equal(r.code, 2);
});
test("switching says that HEAD moved and which files changed", () => {
  const w = fresh(); exec(w, "git switch -c fix"); act(w, { type: "edit", path: "README.md", text: "x\n" }); exec(w, 'git commit -am "x"');
  const r = exec(w, "git switch main");
  assert.deepEqual(r.events, [{ type: "head", repo: "laptop", from: "refs/heads/fix", to: "refs/heads/main" }, { type: "files", repo: "laptop", paths: ["README.md"] }]);
  assert.equal(exec(w, "git switch -c new").events[0].type, "ref");
});
test("branch names in lists carry tones", () => {
  const w = fresh(); exec(w, "git branch fix"); const spans = exec(w, "git branch").lines.flatMap((l) => l.spans);
  assert.equal(spans.find((s) => s.text === "main").tone, "head"); assert.equal(spans.find((s) => s.text === "fix").tone, "branch");
});
