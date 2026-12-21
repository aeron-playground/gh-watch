import { test } from "node:test";
import assert from "node:assert/strict";
import { act, createWorld, exec, snapshot, restore, view } from "./helpers/sim.mjs";
import { CLONED, GITHUB, README, SEED, fresh, text } from "./helpers/seed.mjs";

const lap = (w) => w.repos.laptop;
const edit = (w, path, t) => act(w, { type: "edit", path, text: t });

test("the seed makes the same three commits every time", () => {
  const w = fresh();
  assert.equal(w.version, 2); assert.equal(w.me, "laptop"); assert.equal(w.clock, 1797552000 + 120);
  assert.equal(lap(w).head, "refs/heads/main");
  assert.equal(Object.keys(lap(w).commits).length, 3);
  assert.deepEqual(Object.keys(lap(w).work.files).sort(), ["README.md", "docs/setup.md", "src/router.js", "src/server.js"]);
  assert.deepEqual(lap(w).work.reflog.map((e) => e.text),
    ["commit: Write the setup guide", "commit: Add the router", "commit (initial): Start the project"]);
  assert.deepEqual(fresh(), w);
});

test("the world is plain data", () => { const w = fresh(); assert.deepEqual(JSON.parse(JSON.stringify(w)), w); });

test("an edit changes one file and says so", () => {
  const w = fresh(); const r = edit(w, "README.md", README.replace("teh", "the"));
  assert.equal(r.code, 0); assert.equal(r.lines[0].kind, "note");
  assert.equal(text(r), "You edited README.md: 1 line changed");
  assert.deepEqual(r.events, [{ type: "files", repo: "laptop", paths: ["README.md"] }]);
  assert.equal(w.clock, 1797552000 + 180);
});

test("an edit adds the last newline and drops Windows line ends", () => {
  const w = fresh(); edit(w, "a.txt", "one\r\ntwo");
  assert.equal(lap(w).work.files["a.txt"], "one\ntwo\n");
  edit(w, "empty.txt", ""); assert.equal(lap(w).work.files["empty.txt"], "");
  assert.equal(text(edit(w, "a.txt", "one\nTWO\nthree\n")), "You edited a.txt: 2 lines changed");
});

test("new file, deleted file, no change", () => {
  const w = fresh();
  assert.equal(text(edit(w, "notes/todo.txt", "one\n")), "You made a new file: notes/todo.txt");
  assert.equal(text(edit(w, "docs/setup.md", null)), "You deleted docs/setup.md");
  const same = edit(w, "README.md", README);
  assert.equal(text(same), "README.md did not change"); assert.deepEqual(same.events, []);
  assert.equal(edit(w, "nope.txt", null).err, "sim.no-such-file");
});

test("bad file names are refused and nothing changes", () => {
  for (const p of ["", "/abs", "a//b", "../up", "a/../b", "./a", "a/", ".git/config", "a/.git/x", ".gitignore", "a/.gitattributes",
    "my file.txt", "naïve.txt", "a\\b", "-rf", "src", "README.md/x", "constructor", "toString", "__proto__"]) {
    const w = fresh(); const before = snapshot(w); const r = edit(w, p, "x\n");
    assert.equal(r.code, 2, p); assert.match(r.err, /^sim\.(bad-path|path-is-folder)$/, p); assert.equal(r.lines[0].kind, "note", p);
    w.clock -= 60; assert.equal(snapshot(w), before, p);
  }
});

test("a file can be too big, and there can be too many", () => {
  const w = fresh();
  assert.equal(edit(w, "big.txt", "x\n".repeat(401)).err, "sim.file-too-big");
  assert.equal(edit(w, "wide.txt", "x".repeat(20_001)).err, "sim.file-too-big");
  for (let i = 0; i < 56; i++) assert.equal(edit(w, `f${i}.txt`, "x\n").code, 0);
  assert.equal(edit(w, "one-more.txt", "x\n").err, "sim.too-many-files");
  assert.equal(edit(w, "f0.txt", "changed\n").code, 0);
});

test("snapshot and restore put everything back", () => {
  const w = fresh(); const snap = snapshot(w); edit(w, "README.md", null); restore(w, snap); assert.deepEqual(w, fresh());
});

test("a broken action is refused, not thrown", () => {
  const w = fresh();
  for (const bad of [null, {}, { type: "nope" }, { type: "edit" }, { type: "edit", path: 3, text: "x" }, { type: "edit", path: "a.txt", text: 3 }]) {
    const r = act(w, bad); assert.equal(r.code, 2, JSON.stringify(bad)); assert.match(r.err, /^sim\./);
  }
});

test("the github start has the project on GitHub only, and the shell at home", () => {
  const w = createWorld(GITHUB);
  assert.deepEqual(Object.keys(w.repos), ["lumen-dev/lumen"]);
  assert.equal(w.repos["lumen-dev/lumen"].work, undefined);
  assert.deepEqual(w.repos["lumen-dev/lumen"].refs, { "refs/heads/main": fresh().repos.laptop.refs["refs/heads/main"] });
  assert.equal(w.cwd, "/home/you");
  assert.deepEqual(w.github, { parents: {}, prs: [] });
  assert.deepEqual(Object.keys(w.people), ["mira", "jonas"]);
  assert.equal(w.maintainer, "mira");
  assert.deepEqual(view(w).repos.map((r) => r.name), ["lumen-dev/lumen"]);
});

test("the cloned start is a clone of your fork with upstream fetched", () => {
  const w = createWorld(CLONED), l = w.repos.laptop, tip = fresh().repos.laptop.refs["refs/heads/main"];
  assert.deepEqual(Object.keys(w.repos), ["lumen-dev/lumen", "you/lumen", "laptop"]);
  assert.deepEqual(w.github.parents, { "you/lumen": "lumen-dev/lumen" });
  assert.deepEqual(l.remotes, { origin: "https://github.com/you/lumen.git", upstream: "https://github.com/lumen-dev/lumen.git" });
  assert.deepEqual(l.track, { main: { remote: "origin", merge: "refs/heads/main" } });
  assert.deepEqual(l.refs, { "refs/heads/main": tip, "refs/remotes/origin/main": tip, "refs/remotes/upstream/main": tip });
  assert.deepEqual(l.sym, { "refs/remotes/origin/HEAD": "refs/remotes/origin/main", "refs/remotes/upstream/HEAD": "refs/remotes/upstream/main" });
  assert.deepEqual(l.work.reflog.map((e) => e.text), ["clone: from https://github.com/you/lumen.git"]);
  assert.equal(w.cwd, "/home/you/lumen");
});

test("the laptop start is milestone 1's world in the project folder", () => {
  const w = createWorld(SEED);
  assert.deepEqual(Object.keys(w.repos), ["laptop"]);
  assert.equal(w.cwd, "/home/you/lumen");
  assert.deepEqual(w.github, { parents: {}, prs: [] });
});

test("snapshot and restore keep the folder, GitHub and the people", () => {
  const w = createWorld(CLONED);
  w.cwd = "/home/you"; w.github.prs.push({ number: 1 });
  const snap = snapshot(w);
  w.cwd = "/home/you/lumen"; w.github.prs = []; w.people = {}; w.maintainer = "";
  restore(w, snap);
  assert.equal(w.cwd, "/home/you"); assert.deepEqual(w.github.prs, [{ number: 1 }]);
  assert.deepEqual(Object.keys(w.people), ["mira", "jonas"]); assert.equal(w.maintainer, "mira");
});

test("outside a project, git commands fail and edits are refused", () => {
  const w = createWorld(GITHUB), before = snapshot(w);
  const r = exec(w, "git status");
  assert.equal(r.code, 128); assert.equal(r.err, "git.no-repo");
  assert.equal(text(r), "fatal: not a git repository (or any of the parent directories): .git");
  assert.equal(act(w, { type: "edit", path: "README.md", text: "x" }).err, "sim.bad-action");
  assert.equal(snapshot(w).replace(/"clock":\d+/, ""), before.replace(/"clock":\d+/, ""));
});
