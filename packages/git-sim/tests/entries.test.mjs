import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { GITHUB } from "./helpers/seed.mjs";

const dist = new URL("../dist/", import.meta.url);
// Runs the code in a new process, because a module loads only once in each process.
const alone = (code) => JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e",
  `const dist = ${JSON.stringify(dist.href)}, GITHUB = ${JSON.stringify(GITHUB)}; const say = (x) => console.log(JSON.stringify(x)); ${code}`], { encoding: "utf8" }));

test("start runs step 1 without the later commands", () => {
  const r = alone(`
    const s = await import(dist + "start.mjs"), w = s.createWorld(GITHUB);
    const lines = ["git clone https://github.com/you/lumen.git && cd lumen", "git status; ls", "git rebase main", "gh pr create --fill", "help", "git dif", "git log | cat", "git status && git merge main", "git push -u origin fix", "git fetch upstream", "git branch"];
    say({ code: s.exec(w, "gh repo fork lumen-dev/lumen").code, fork: "you/lumen" in w.repos, ready: lines.map((l) => s.loaded(l)) });`);
  assert.deepEqual(r, { code: 0, fork: true, ready: [true, true, false, false, false, false, false, false, true, false, false] });
});

test("later adds every other command", () => {
  const r = alone(`
    const s = await import(dist + "start.mjs"), few = Object.keys(s.GIT).length;
    await import(dist + "later.mjs");
    const all = await import(dist + "index.mjs");
    say({ few, ready: ["git rebase main", "gh pr create --fill", "help"].map((l) => s.loaded(l)), git: Object.keys(s.GIT).sort(), same: all.GIT === s.GIT, gh: Object.keys(all.GH).sort() });`);
  assert.ok(r.few < 12, `${r.few} commands at the start`);
  assert.deepEqual(r.ready, [true, true, true]);
  assert.equal(r.same, true);
  assert.deepEqual(r.gh, ["auth", "pr", "repo"]);
  assert.deepEqual(r.git, ["add", "branch", "checkout", "cherry-pick", "commit", "diff", "fetch", "log", "merge", "pull", "push", "rebase", "reflog", "remote", "reset", "restore", "revert", "show", "stash", "status", "switch"]);
});

test("help brings the hints and Tab, and works beside start", () => {
  const r = alone(`
    const s = await import(dist + "start.mjs"), h = await import(dist + "help.mjs"), w = s.createWorld(GITHUB);
    const line = "git status", res = s.exec(w, line);
    say({ hint: h.hintFor(w, line, res).kind, tab: h.complete(w, "gh re").options });`);
  assert.deepEqual(r, { hint: "hint", tab: ["repo"] });
});
