import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld, exec, parseLine, snapshot } from "./helpers/sim.mjs";
import { GITHUB, SEED, text } from "./helpers/seed.mjs";

const parts = (line) => parseLine(line).parts.map((p) => [p.words, p.then]);
const last = (r) => r.lines.at(-1).spans.map((s) => s.text).join("");

test("parseLine splits on && and ; outside quotes", () => {
  assert.deepEqual(parts(`git add . && git commit -m 'a && b'; git log`), [[["git", "add", "."], "&&"], [["git", "commit", "-m", "a && b"], ";"], [["git", "log"], null]]);
  assert.deepEqual(parts("git status&&git log;"), [[["git", "status"], "&&"], [["git", "log"], ";"]]);
  assert.deepEqual(parts("git status # a note && more"), [[["git", "status"], null]]);
});

test("echo can write a file, and > needs echo", () => {
  assert.deepEqual(parseLine("echo hi there > notes.txt").parts[0].to, { path: "notes.txt", append: false });
  assert.deepEqual(parseLine("echo hi>>notes.txt").parts[0], { words: ["echo", "hi"], then: null, to: { path: "notes.txt", append: true } });
  for (const line of ["git log > out.txt", "echo hi 2> err.txt", "echo hi >", "echo a > x > y", "echo hi | cat", "echo hi & ls"]) assert.equal(parseLine(line).err, "sim.not-supported", line);
});

test("~ is the home folder after cd, and refused elsewhere", () => {
  assert.deepEqual(parseLine("cd ~/lumen").parts[0].words, ["cd", "/home/you/lumen"]);
  assert.deepEqual(parseLine("cd ~").parts[0].words, ["cd", "/home/you"]);
  assert.equal(parseLine("git add ~/x").err, "sim.not-supported");
});

test("an empty part runs nothing", () => {
  for (const line of ["git status && && git log", "; git status", "git status &&", "git status ;; git log"]) {
    const w = createWorld(SEED), before = snapshot(w);
    const r = exec(w, line);
    assert.equal(r.err, "sim.not-supported", line); assert.equal(r.lines.length, 1, line);
    w.clock -= 60; assert.equal(snapshot(w), before, line);
  }
});

test("a failing part stops the && chain, and ; goes on", () => {
  const w = createWorld(GITHUB);
  const r = exec(w, "cd lumen && git status");
  assert.equal(r.code, 1); assert.equal(r.err, "shell.no-such-file"); assert.equal(w.cwd, "/home/you");
  assert.equal(text(r), "bash: cd: lumen: No such file or directory");
  const r2 = exec(w, "cd lumen; pwd");
  assert.equal(last(r2), "/home/you"); assert.equal(r2.code, 0); assert.equal(r2.err, undefined);
  assert.equal(exec(w, "git status && pwd; pwd").lines.length, 2); // the fatal line, then the last pwd
});

test("one line moves the clock once, and its commits share a time", () => {
  const w = createWorld(SEED), t = w.clock;
  exec(w, 'echo a > a.txt && git add a.txt && git commit -m "A" && echo b > b.txt && git add b.txt && git commit -m "B"');
  assert.equal(w.clock, t + 60);
});

test("a simulator limit anywhere in a chain undoes the whole line", () => {
  const w = createWorld(SEED), before = snapshot(w);
  const r = exec(w, "echo hi > a.txt && git add a.txt && vim a.txt");
  assert.equal(r.err, "sim.editor"); assert.equal(r.code, 2);
  assert.match(text(r), /Nothing in this line ran/);
  w.clock -= 60; assert.equal(snapshot(w), before);
});

test("editors get a way out, not silence", () => {
  for (const e of ["vim README.md", "nano x", "code .", "emacs notes.txt", "vi a", "nvim"]) {
    const r = exec(createWorld(SEED), e);
    assert.equal(r.err, "sim.editor", e); assert.match(text(r), /echo "text" > file/, e);
  }
});

test("twenty parts in one line all run", () => {
  const w = createWorld(SEED);
  exec(w, Array.from({ length: 20 }, (_, i) => `echo ${i} >> n.txt`).join(" && "));
  assert.equal(w.repos.laptop.work.files["n.txt"].split("\n").length, 21);
});

test("files stay in the project folder, and cd stays in its top folder", () => {
  const w = createWorld(SEED);
  assert.equal(exec(w, "cd src").err, "sim.not-supported");
  exec(w, "cd ..");
  for (const line of ["echo hi > x.txt", "touch x", "cat lumen/README.md", "rm lumen/README.md", "mkdir web"]) assert.equal(exec(w, line).err, "sim.not-supported", line);
  assert.equal(exec(w, "cd ~/lumen").code, 0); assert.equal(w.cwd, "/home/you/lumen");
});

test("mkdir makes an empty folder that git never sees, and a file inside fills it", () => {
  const w = createWorld(SEED), work = w.repos.laptop.work;
  exec(w, "mkdir web && mkdir web/css");
  assert.deepEqual(work.dirs, ["web/css"]);
  exec(w, "touch web/css/site.css");
  assert.deepEqual(work.dirs, []);
  exec(w, "rm web/css/site.css");
  assert.deepEqual(work.dirs, ["web/css"]);
  exec(w, "rm -r web");
  assert.deepEqual(work.dirs, []);
});

test("clear and help work anywhere", () => {
  const w = createWorld(GITHUB);
  assert.deepEqual(exec(w, "clear").events, [{ type: "clear" }]);
  assert.match(text(exec(w, "help")), /git/);
});

test("help and the unknown-command note name gh and git clone", () => {
  const said = text(exec(createWorld(GITHUB), "help"));
  for (const word of ["clone", "gh repo fork", "gh pr create"]) assert.ok(said.includes(word), word);
  assert.match(text(exec(createWorld(GITHUB), "foo")), /git, gh and a few shell commands/);
});
