import { test } from "node:test";
import assert from "node:assert/strict";
import { act, exec, headId, commitAt } from "./helpers/sim.mjs";
import { fresh, text } from "./helpers/seed.mjs";

test("commit without -m asks for a message instead of opening an editor", () => {
  const w = fresh(); act(w, { type: "edit", path: "README.md", text: "x\n" }); exec(w, "git add .");
  for (const line of ["git commit", "git commit --amend", "git commit -a"]) {
    const r = exec(w, line); assert.equal(r.err, "sim.no-editor", line); assert.equal(r.code, 2); assert.match(text(r), /editor/); assert.match(text(r), /-m/);
  }
});
test("a commit says which commit is new, an amend says which one it replaces", () => {
  const w = fresh(); const before = headId(w.repos.laptop); act(w, { type: "edit", path: "README.md", text: "x\n" });
  const r = exec(w, 'git commit -am "One"'); const one = headId(w.repos.laptop);
  assert.deepEqual(r.events, [{ type: "commit", repo: "laptop", id: one }, { type: "ref", repo: "laptop", name: "refs/heads/main", from: before, to: one }]);
  const a = exec(w, 'git commit --amend -m "Two"'); const two = headId(w.repos.laptop);
  assert.deepEqual(a.events.slice(0, 2), [{ type: "commit", repo: "laptop", id: two }, { type: "copy", repo: "laptop", pairs: [[one, two]] }]);
});
test("committing only some paths is a simulator limit", () => {
  const w = fresh(); act(w, { type: "edit", path: "README.md", text: "x\n" });
  for (const line of ['git commit -m "One" README.md', 'git commit -m "One" -- README.md']) assert.equal(exec(w, line).err, "sim.not-supported", line);
});
test("the reflog says commit, and commit (amend) for an amend", () => {
  const w = fresh(); act(w, { type: "edit", path: "README.md", text: "x\n" }); exec(w, 'git commit -am "One"'); exec(w, 'git commit --amend -m "Two"');
  assert.deepEqual(w.repos.laptop.work.reflog.slice(0, 2).map((e) => e.text), ["commit (amend): Two", "commit: One"]);
  assert.equal(commitAt(w.objects, headId(w.repos.laptop)).author.time, 1797552000 + 240);
  assert.equal(commitAt(w.objects, headId(w.repos.laptop)).committer.time, 1797552000 + 300);
});
