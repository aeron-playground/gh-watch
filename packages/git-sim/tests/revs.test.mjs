import { test } from "node:test";
import assert from "node:assert/strict";
import { act, exec, headId, resolve, isAncestor, mergeBases, between } from "./helpers/sim.mjs";
import { fresh, README } from "./helpers/seed.mjs";
import { world } from "./helpers/parity.mjs";
import { typo, c } from "./helpers/steps.mjs";

test("ways to name a commit", () => {
  const w = fresh(); const tip = headId(w.repos.laptop); const one = resolve(w, "HEAD~1");
  for (const r of ["HEAD", "@", "main", "refs/heads/main", "heads/main", tip, tip.slice(0, 7), tip.slice(0, 4), "HEAD~0", "main^0"]) assert.equal(resolve(w, r), tip, r);
  for (const r of ["HEAD^", "HEAD~", "main~1", "HEAD^1", one.slice(0, 8) + "~0"]) assert.equal(resolve(w, r), one, r);
  assert.equal(resolve(w, "HEAD~1^"), resolve(w, "HEAD~2"));
  for (const r of ["HEAD~9", "HEAD^2", "nope", "abc", "", "HEAD~x", "0".repeat(40), "@{u}"]) assert.equal(resolve(w, r), null, r);
});
test("ancestors, merge base and ranges", () => {
  const w = fresh(); const s = w.objects; const [c3, c2, c1] = ["HEAD", "HEAD~1", "HEAD~2"].map((r) => resolve(w, r));
  assert.ok(isAncestor(s, c1, c3)); assert.ok(isAncestor(s, c3, c3)); assert.ok(!isAncestor(s, c3, c1));
  assert.deepEqual(mergeBases(s, c2, c3), [c2]); assert.deepEqual(between(s, c1, c3), [c3, c2]); assert.deepEqual(between(s, null, c2), [c2, c1]);
});
test("diff lines carry tones", () => {
  const w = fresh(); act(w, { type: "edit", path: "README.md", text: README.replace("teh", "the") });
  const lines = exec(w, "git diff").lines; const tone = (start) => lines.find((l) => l.spans[0].text.startsWith(start)).spans[0].tone;
  assert.equal(tone("+Lumen"), "added"); assert.equal(tone("-Lumen"), "removed"); assert.equal(tone("@@"), "dim");
});
test("a name that looks like an object key is just an unknown name", () => {
  const w = fresh();
  for (const r of ["constructor", "__proto__", "toString", "refs/heads/constructor", "HEAD~-1", "HEAD^^^^", "~1", "^", "HEAD~1.5", " HEAD"]) assert.equal(resolve(w, r), null, r);
});
test("log marks where HEAD and the branch are", () => {
  const w = fresh(); const line = exec(w, "git log --oneline -n 1").lines[0];
  assert.deepEqual(line.spans.map((s) => s.tone ?? "-"), ["dim", "-", "head", "-", "branch", "-"]);
  assert.equal(line.spans.map((s) => s.text).join(""), `${headId(w.repos.laptop).slice(0, 7)} (HEAD -> main) Write the setup guide`);
});
test("revision forms the simulator cannot read yet stop every command with a note", () => {
  const forms = ["@{1}", "main@{1}", "fix@{0}", "@{-1}", "@@{1}", "ORIG_HEAD", "MERGE_HEAD", "HEAD:README.md", ":/router", "HEAD^{commit}", "HEAD^{}", "HEAD^!", "HEAD@{yesterday}"];
  const commands = ["git log -n 1 X", "git show X", "git diff X", "git reset --hard X", "git switch X", "git switch --detach X", "git checkout X", "git merge X",
    "git cherry-pick X", "git revert X", "git rebase X", "git branch side X", "git log HEAD~1..X", "git stash apply X"];
  const w = world(["git switch -c fix", typo, c("Fix"), "git switch main", "git stash"]);
  const before = JSON.stringify(w.repos);
  for (const form of forms) for (const cmd of commands) {
    const line = cmd.replace("X", form);
    assert.equal(exec(w, line).err, "sim.not-yet", line);
    assert.equal(JSON.stringify(w.repos), before, line);
  }
  assert.match(exec(w, "git log -n 1 @{1}").lines.map((l) => l.spans.map((s) => s.text).join("")).join(" "), /reflog/);
});
test("the reflog forms the simulator knows still work", () => {
  const w = world(["git switch -c fix", typo, c("Fix"), "git switch main"]);
  for (const line of ["git log -n 1 HEAD@{1}", "git log -n 1 HEAD@{1}~1"]) assert.equal(exec(w, line).code, 0, line);
  assert.equal(exec(w, "git log -n 1 @{u}").err, "git.no-upstream");
  exec(w, "git switch --detach HEAD");
  for (const line of ["git log -n 1 @{1}", "git log -n 1 @{0}~1"]) assert.equal(exec(w, line).code, 0, line);
});
