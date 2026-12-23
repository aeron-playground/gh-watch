import { test } from "node:test";
import assert from "node:assert/strict";
import { ERR, GH, GIT, SHELL_COMMANDS, act, createWorld, exec, hintFor, parseLine } from "./helpers/sim.mjs";
import { rm, sub, take, world } from "./helpers/parity.mjs";
import { CLONED, GITHUB, SEED, text } from "./helpers/seed.mjs";
import { c, clash, tiny, typo } from "./helpers/steps.mjs";

const said = (h) => h.spans.map((s) => s.text).join("");
// Runs the line on a copy and returns its hint's text.
const hintText = (w, line) => { const copy = structuredClone(w); const h = hintFor(copy, line, exec(copy, line)); return h ? said(h) : ""; };
const worlds = () => [createWorld(SEED), createWorld(GITHUB), createWorld(CLONED), world([...clash, "git merge fix"]), world(["git switch -c fix", typo], CLONED)];
const every = (each) => { for (const w of worlds()) for (const code of Object.keys(ERR)) each(w, code, hintFor(w, "git status", { lines: [], events: [], code: ERR[code], err: code })); };
const LOST = new Set(["sim.unknown-flag", "sim.not-yet", "sim.unknown-command", "git.unknown-command", "gh.unknown", "sim.unclosed-quote"]);

test("every error code has a hint", () => {
  every((w, code, h) => assert.ok(h && h.kind === "hint" && said(h).trim(), code));
});

test("hints are short: at most two sentences of at most 20 words", () => {
  every((w, code, h) => {
    const sentences = said(h).split(/(?<=[.?!])\s+/).filter(Boolean);
    assert.ok(sentences.length <= 2, `${code}: ${said(h)}`);
    for (const s of sentences) assert.ok(s.split(/\s+/).length <= 20, `${code}: ${s}`);
  });
});

test("every command in a hint is one the simulator knows and takes", () => {
  every((w, code, h) => {
    for (const span of h.spans.filter((s) => s.tone === "cmd")) {
      const parsed = parseLine(span.text);
      assert.ok(!("err" in parsed), `${code}: ${span.text}`);
      for (const { words } of parsed.parts) {
        const known = words[0] === "git" ? Object.hasOwn(GIT, words[1]) || words[1] === "clone" : words[0] === "gh" ? Object.hasOwn(GH, words[1]) : Object.hasOwn(SHELL_COMMANDS, words[0]);
        assert.ok(known, `${code}: ${span.text}`);
      }
      const r = exec(structuredClone(w), span.text);
      assert.ok(!LOST.has(r.err), `${code}: ${span.text} gives ${r.err}`);
    }
  });
});

test("hints use the world", () => {
  assert.match(hintText(createWorld(GITHUB), "git status"), /gh repo fork|git clone/);
  assert.match(hintText(world(["cd .."], CLONED), "git status"), /cd lumen/);
  const w = world(["git switch -c fix", typo, c("Fix a typo")], CLONED);
  assert.match(hintText(w, "git push"), /git push -u origin fix/);
  assert.match(hintText(world([...clash, "git merge fix"]), "git commit -m 'Done'"), /git add README\.md/);
  assert.match(hintText(world([...clash, "git merge fix"]), "git switch fix"), /git merge --abort/);
});

test("the way out that a hint names works, whatever is stopped half way", () => {
  const stopped = { merge: "git merge fix", rebase: "git rebase fix", "cherry-pick": "git cherry-pick fix", revert: "git revert HEAD~1" };
  for (const [kind, start] of Object.entries(stopped)) {
    const before = kind === "revert" ? ["echo one > a.txt", "git add a.txt", c("One"), "echo two > a.txt", "git commit -am 'Two'"] : clash;
    const w = kind === "revert" ? world([...before, "echo three > a.txt", "git commit -am 'Three'"], CLONED) : world(before);
    const first = hintText(w, start);
    assert.ok(first.includes(`git ${kind} --`), `${start}: ${first}`);
    exec(w, start);
    for (const line of ["git switch main", "git switch -c other", start, "git merge fix", "git rebase fix", "git pull", "git cherry-pick HEAD", "git revert HEAD", "git commit -m 'Done'"]) {
      const hint = hintText(w, line);
      for (const [way, k] of hint.matchAll(/git (\S+) --(?:abort|continue|skip)/g)) assert.equal(k, kind, `${line} during a ${kind}: ${way}`);
      for (const [way] of hint.matchAll(/git \S+ --abort/g)) assert.equal(exec(structuredClone(w), way).code, 0, `${line} during a ${kind}: ${way}`);
    }
  }
});

test("a hint about a revert says revert", () => {
  const w = world([typo, c("Fix a typo")], CLONED);
  assert.match(hintText(w, "git revert --abort"), /^No revert is going on/);
  assert.match(hintText(w, "git cherry-pick --abort"), /^No cherry-pick is going on/);
});

test("a refused push points the right way out", () => {
  const rewrote = world(["git switch -c fix", typo, c("Fix a typo"), "git push -u origin fix", "git commit --amend -m 'Fix the typo'"], CLONED);
  assert.match(hintText(rewrote, "git push"), /git push --force-with-lease/);
  const behind = world([typo, c("Fix a typo")], CLONED);
  act(behind, { type: "push", by: "jonas", repo: "you/lumen", branch: "main", message: "Note", files: { "notes.md": "n\n" } });
  assert.match(hintText(behind, "git push"), /git pull --rebase/);
});

test("hintFor gives nothing after a success", () => {
  const w = createWorld(SEED);
  assert.equal(hintFor(w, "git status", exec(w, "git status")), null);
});

test("git commit without -m fills the input", () => {
  assert.equal(exec(world([typo, "git add README.md"]), "git commit").fill, 'git commit -m ""');
  assert.equal(exec(world([typo]), "git commit -a").fill, 'git commit -a -m ""');
  assert.equal(exec(createWorld(SEED), "git commit").err, "commit.nothing", "with nothing staged, git stops before any editor");
});

test("an unknown program or gh word names the nearest one", () => {
  assert.match(text(exec(createWorld(SEED), "gti status")), /Did you mean git\?/);
  assert.match(hintText(createWorld(SEED), "gti status"), /git status/);
  const w = createWorld(CLONED);
  assert.match(text(exec(w, "gh prr list")), /Did you mean this\?\n\tpr/);
  assert.match(text(exec(w, "gh pr creat --fill")), /unknown command "creat" for "gh pr"[^]*\tcreate/);
  assert.match(hintText(w, "gh pr creat --fill"), /gh pr create --fill/);
});

test("after cloning the original, the push hint leads to the fork instead of round in a loop", () => {
  const w = world(["git clone https://github.com/lumen-dev/lumen.git", "cd lumen", "git switch -c fix", typo, c("Fix a typo")], GITHUB);
  assert.match(hintText(w, "git push -u origin fix"), /gh repo fork/);
  exec(w, "gh repo fork");
  const h = hintText(w, "git push -u origin fix");
  assert.match(h, /git remote add fork https:\/\/github\.com\/you\/lumen\.git/);
  assert.match(h, /git push -u fork fix/);
  for (const line of ["git remote add fork https://github.com/you/lumen.git", "git push -u fork fix"]) assert.equal(exec(w, line).code, 0, line);
});

test("in a chain, the hint and the fill use the part that failed", () => {
  const team = { type: "push", by: "jonas", repo: "you/lumen", branch: "main", message: "Team", files: { "team.txt": "t\n" } };
  const w = world([team, { type: "edit", path: "notes.txt", text: "n\n" }], CLONED);
  const h = hintText(w, 'git add notes.txt && git commit -m "Notes" && git pull');
  assert.match(h, /git pull --rebase or git pull --no-rebase/);
  assert.match(hintText(createWorld(CLONED), "git status && git switch HEAD~1"), /git switch --detach HEAD~1 /);
  assert.equal(exec(world([typo]), "git add . && git commit").fill, 'git add . && git commit -m ""');
  assert.equal(exec(world([typo]), "git commit -a  &&  git status # done").fill, 'git commit -a -m ""  &&  git status # done');
});

test("at home, the hint says how to get the project", () => {
  assert.match(hintText(createWorld(GITHUB), "cd lumen"), /gh repo fork lumen-dev\/lumen --clone/);
  assert.match(hintText(world(["gh repo fork lumen-dev/lumen"], GITHUB), "cd lumen"), /gh repo clone you\/lumen/);
  assert.match(hintText(createWorld(GITHUB), "gh pr list"), /gh repo fork lumen-dev\/lumen --clone/);
  assert.doesNotMatch(text(exec(createWorld(GITHUB), "gh pr list")), /cd lumen/);
  assert.doesNotMatch(hintText(createWorld(SEED), "gh pr list"), /cd lumen/, "the learner is in the project already");
});

test("adding or committing a file that still has marker lines works as in git, and then warns", () => {
  const warn = "README.md still has the marker lines of the conflict. Git does not check that, so take them out.";
  const after = (w, line) => { const r = exec(w, line); assert.equal(r.code, 0, line); return said(hintFor(w, line, r)); };
  assert.equal(after(world([...clash, "git merge fix"]), "git add README.md"), warn);
  assert.equal(after(world([...clash, "git merge fix"]), 'git commit -am "Merge"'), warn);
  const solved = world([...clash, "git merge fix", take("README.md", "both")]);
  assert.equal(hintFor(solved, "git add .", exec(solved, "git add .")), null);
});

test("one marker line that stayed behind gets the warning too", () => {
  const w = world([...clash, "git merge fix"]), torn = w.repos.laptop.work.files["README.md"];
  for (const keep of ["<<<<<<<", ">>>>>>>"]) {
    act(w, { type: "edit", path: "README.md", text: torn.split("\n").filter((l) => l.startsWith(keep) || !/^[<=>]{7}/.test(l)).join("\n") });
    assert.match(said(hintFor(w, "git add README.md", exec(w, "git add README.md"))), /still has the marker lines/, keep);
  }
  act(w, { type: "edit", path: "README.md", text: "Title\n=======\n<<<<<<<<<< a drawing\n" }); // a heading and a drawing are not a conflict
  assert.equal(hintFor(w, "git add README.md", exec(w, "git add README.md")), null);
});

test("a file that is fixed after git add is not blamed: git still has the older copy", () => {
  const w = world([...clash, "git merge fix", "git add README.md", { type: "edit", path: "README.md", text: "fixed\n" }]);
  const after = (line) => { const r = exec(w, line); assert.equal(r.code, 0, line); return said(hintFor(w, line, r)); };
  const older = "Git still has an older copy of README.md, with the marker lines. git add README.md gives it the file as it is now.";
  assert.equal(after("git commit --no-edit"), older);
  assert.equal(hintFor(w, "git add README.md", exec(w, "git add README.md")), null);
});

test("after one side was taken, the hint names the git add that is still missing", () => {
  const w = world([...clash, "git merge fix"]);
  assert.equal(hintText(w, "git checkout --theirs README.md"), "Next: git add README.md.");
  assert.equal(hintText(w, "git restore --ours README.md"), "Next: git add README.md.");
  assert.equal(hintText(w, "git checkout --theirs README.md && git add README.md"), "");
  const gone = world(["git switch -c fix", typo, sub("docs/setup.md", "Setup", "Set up"), c("Change both"), "git switch main", tiny, rm("docs/setup.md"), c("Delete one"), "git merge fix"]);
  assert.equal(hintText(gone, "git checkout --theirs README.md"), "Next: git add README.md.", "a deleted file that nobody asked for stays out");
  assert.equal(hintText(gone, "git restore --theirs ."), "Next: git add README.md docs/setup.md.");
  assert.equal(hintText(w, "git status"), "");
});
