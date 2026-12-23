import { test } from "node:test";
import assert from "node:assert/strict";
import { complete } from "./helpers/sim.mjs";
import { world } from "./helpers/parity.mjs";
import { CLONED, GITHUB } from "./helpers/seed.mjs";
import { c, typo } from "./helpers/steps.mjs";

test("complete fills commands, branches, remotes, files and PR numbers", () => {
  const w = world(["git switch -c fix-typo"], CLONED);
  assert.deepEqual(complete(w, "gi"), { start: 0, options: ["git"] });
  assert.deepEqual(complete(w, "git sw"), { start: 4, options: ["switch"] });
  assert.deepEqual(complete(w, "git switch f"), { start: 11, options: ["fix-typo"] });
  assert.deepEqual(complete(w, "git rebase up"), { start: 11, options: ["upstream/main"] });
  assert.deepEqual(complete(w, "git push "), { start: 9, options: ["origin", "upstream"] });
  assert.deepEqual(complete(w, "git push origin f"), { start: 16, options: ["fix-typo"] });
  assert.deepEqual(complete(w, "git add src/s"), { start: 8, options: ["src/server.js"] });
  assert.deepEqual(complete(w, "cat d"), { start: 4, options: ["docs/"] });
  assert.deepEqual(complete(w, "gh pr c"), { start: 6, options: ["checkout", "close", "create"] });
});

test("complete knows which words take which names", () => {
  const w = world(["git switch -c fix-typo", typo, c("Fix a typo"), "git push -u origin fix-typo", "gh pr create --fill"], CLONED);
  assert.deepEqual(complete(w, "git switch o"), { start: 11, options: [] }, "switch takes your branches, not labels");
  assert.deepEqual(complete(w, "git log o"), { start: 8, options: ["origin/fix-typo", "origin/main"] });
  assert.deepEqual(complete(w, "git branch -d f"), { start: 14, options: ["fix-typo"] });
  assert.deepEqual(complete(w, "git branch f"), { start: 11, options: [] }, "a new branch name is yours to type");
  assert.deepEqual(complete(w, "git fetch upstream "), { start: 19, options: ["main"] });
  assert.deepEqual(complete(w, "git checkout -- R"), { start: 16, options: ["README.md"] });
  assert.deepEqual(complete(w, "gh pr view "), { start: 11, options: ["1"] });
  assert.deepEqual(complete(w, "gh repo s"), { start: 8, options: ["sync"] });
  assert.deepEqual(complete(w, "git status && git sw"), { start: 18, options: ["switch"] });
  assert.deepEqual(complete(w, "git remote remove u"), { start: 18, options: ["upstream"] });
  assert.deepEqual(complete(w, "cd s"), { start: 3, options: ["src/"] });
  const all = complete(w, "git ").options;
  assert.ok(all.includes("clone") && all.includes("push") && all.includes("status"));
  assert.deepEqual(all, [...new Set(all)].sort());
});

test("outside the project only programs, gh and cd lumen complete", () => {
  const w = world(["gh repo fork lumen-dev/lumen", "git clone https://github.com/you/lumen.git"], GITHUB);
  assert.equal(w.cwd, "/home/you");
  assert.deepEqual(complete(w, "cd l"), { start: 3, options: ["lumen"] });
  assert.deepEqual(complete(w, "git sw"), { start: 4, options: [] });
  assert.deepEqual(complete(w, "git cl"), { start: 4, options: ["clone"] });
  assert.deepEqual(complete(w, "gh pr c"), { start: 6, options: ["checkout", "close", "create"] });
  assert.deepEqual(complete(w, "cat R"), { start: 4, options: [] });
  assert.deepEqual(complete(world([], GITHUB), "cd l"), { start: 3, options: [] }, "no folder before the clone");
});

test("complete gives files after --ours and --theirs", () => {
  const w = world([], CLONED);
  for (const line of ["git checkout --ours RE", "git checkout --theirs RE", "git restore --ours RE"]) assert.deepEqual(complete(w, line).options, ["README.md"], line);
});
