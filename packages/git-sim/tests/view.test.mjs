import { test } from "node:test";
import assert from "node:assert/strict";
import { act, exec, resolve, view } from "./helpers/sim.mjs";
import { fresh } from "./helpers/seed.mjs";
import { world } from "./helpers/parity.mjs";
import { typo, c, clash } from "./helpers/steps.mjs";

test("a fresh world shows three commits, one label and clean files", () => {
  const v = view(fresh()).repos[0]; assert.equal(v.name, "laptop"); assert.equal(v.head.branch, "main");
  assert.deepEqual(v.commits.map((c) => c.subject), ["Start the project", "Add the router", "Write the setup guide"]);
  assert.deepEqual(v.commits.map((c) => c.mine), [false, false, false]); assert.ok(v.commits.every((c) => c.live));
  assert.deepEqual(v.labels, [{ name: "main", id: v.head.id, kind: "local" }]);
  assert.deepEqual(v.files.map((f) => f.path + ":" + f.x + f.y), ["README.md:  ", "docs/setup.md:  ", "src/router.js:  ", "src/server.js:  "]); assert.equal(v.stash, 0); assert.equal(v.op, undefined);
});
test("your commits are marked, and a replaced commit stays as a faded copy", () => {
  const w = world([typo, c("Fix a tpyo")]); const old = resolve(w, "HEAD"); exec(w, 'git commit --amend -m "Fix a typo"'); const v = view(w).repos[0];
  assert.equal(v.commits.find((x) => x.id === old).live, false); assert.equal(v.commits.at(-1).mine, true); assert.equal(v.commits.filter((x) => x.live).length, 4);
});
test("a detached head, a conflict and a stash show up", () => {
  const w = world([...clash, "git merge fix"]); let v = view(w).repos[0]; assert.deepEqual(v.op, { kind: "merge", paths: ["README.md"] });
  assert.equal(v.files.find((f) => f.path === "README.md").x + v.files.find((f) => f.path === "README.md").y, "UU");
  exec(w, "git merge --abort"); exec(w, "git switch --detach HEAD~1"); act(w, { type: "edit", path: "n.txt", text: "n\n" }); exec(w, "git add ."); exec(w, "git stash");
  v = view(w).repos[0]; assert.equal(v.head.branch, undefined); assert.equal(v.stash, 1);
});
test("every label and every parent points at a listed commit", () => {
  const w = world([...clash, "git switch fix", "git rebase main"]); const v = view(w).repos[0]; const ids = new Set(v.commits.map((c) => c.id));
  assert.ok(v.labels.every((l) => ids.has(l.id))); assert.ok(ids.has(v.head.id)); assert.ok(v.commits.every((c) => c.parents.every((p) => ids.has(p))));
  assert.ok(v.commits.every((c, i) => c.parents.every((p) => v.commits.findIndex((x) => x.id === p) < i)));
});
test("stash commits stay off the board until a branch points at one", () => {
  const w = world([typo, "git stash"]); const stashed = w.repos.laptop.work.stash[0];
  assert.equal(view(w).repos[0].commits.length, 3);
  exec(w, "git branch keep stash@{0}"); const v = view(w).repos[0];
  assert.equal(v.commits.length, 5); assert.equal(v.commits.find((x) => x.id === stashed).live, true);
  exec(w, "git branch -D keep"); exec(w, "git stash pop"); assert.equal(view(w).repos[0].commits.length, 3);
});
test("new files in a new folder are listed one by one, and a deleted file stays listed", () => {
  const w = world([]); act(w, { type: "edit", path: "web/a.html", text: "a\n" }); act(w, { type: "edit", path: "web/b.html", text: "b\n" }); act(w, { type: "edit", path: "docs/setup.md", text: null });
  assert.deepEqual(view(w).repos[0].files.map((f) => f.path + ":" + f.x + f.y), ["README.md:  ", "docs/setup.md: D", "src/router.js:  ", "src/server.js:  ", "web/a.html:??", "web/b.html:??"]);
});
