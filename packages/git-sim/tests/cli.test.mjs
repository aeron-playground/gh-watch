import { test } from "node:test";
import assert from "node:assert/strict";
import { act, exec, parseArgs, snapshot, tokenize } from "./helpers/sim.mjs";
import { fresh, text } from "./helpers/seed.mjs";

const run = (w, l) => exec(w, l);

test("words and quotes", () => {
  assert.deepEqual(tokenize(`git commit -m "Fix a typo" -m 'it''s' a\\ b`).words, ["git", "commit", "-m", "Fix a typo", "-m", "its", "a b"]);
  assert.deepEqual(tokenize(`git  log\tHEAD~2  stash@{0} HEAD^`).words, ["git", "log", "HEAD~2", "stash@{0}", "HEAD^"]);
  assert.deepEqual(tokenize(`git commit -m "say \\"hi\\""`).words, ["git", "commit", "-m", 'say "hi"']);
  assert.deepEqual(tokenize(`git commit -m "" -m 'two\nlines'`).words, ["git", "commit", "-m", "", "-m", "two\nlines"]);
  assert.deepEqual(tokenize(`git commit -m 'costs $5 | > * ;' # a note`).words, ["git", "commit", "-m", "costs $5 | > * ;"]);
  assert.deepEqual(tokenize(`git commit -m "5 $ and fix#1"`).words, ["git", "commit", "-m", "5 $ and fix#1"]);
  assert.deepEqual(tokenize("   ").words, []);
});

test("flags", () => {
  const spec = { "-m": "value", "-a": "flag", "--amend": "flag", "-n": "value", "--max-count": "value" };
  assert.deepEqual(parseArgs(["-am", "x", "f"], spec), { opts: { "-a": true, "-m": ["x"] }, args: ["f"], paths: null });
  assert.deepEqual(parseArgs(["-m", "a", "-m", "b", "--", "-m"], spec).opts["-m"], ["a", "b"]);
  assert.deepEqual(parseArgs(["-n3", "--", "p"], spec), { opts: { "-n": ["3"] }, args: [], paths: ["p"] });
  assert.deepEqual(parseArgs(["-2", "-", "--amend"], spec), { opts: { "-n": ["2"], "--amend": true }, args: ["-"], paths: null });
  assert.deepEqual(parseArgs(["--max-count=4"], spec, { "--max-count": "-n" }).opts, { "-n": ["4"] });
  assert.throws(() => parseArgs(["--wat"], spec)); assert.throws(() => parseArgs(["-m"], spec)); assert.throws(() => parseArgs(["-ax"], spec));
});

test("an empty line does nothing", () => { const w = fresh(); assert.deepEqual(run(w, "  "), { lines: [], events: [], code: 0 }); });

test("simulator limits get a note, exit code 2 and a sim code", () => {
  for (const [line, err, says] of [
    ["python3 x.py", "sim.unknown-command", "python3"], ["vim README.md", "sim.editor", "editor"], ["git tag v1", "sim.not-yet", "git tag"], ["git status --wat", "sim.unknown-flag", "--wat"],
    ['git commit -m "open', "sim.unclosed-quote", "quote"], ["git commit -m “Fix a typo”", "sim.curly-quotes", "“"],
    ["git status | cat", "sim.not-supported", "|"], ["git add *", "sim.not-supported", "*"], ["git status > out.txt", "sim.not-supported", ">"],
    ["git log $HOME", "sim.not-supported", "$"], ["git status && && git log", "sim.not-supported", "empty"], ["git status &", "sim.not-supported", "&"],
    ["git status\ngit log", "sim.not-supported", "line"], ['git commit -m "costs $HOME"', "sim.not-supported", "$"], ["git add ~/x", "sim.not-supported", "~"],
    ["git status " + "x".repeat(10_000), "sim.too-long", "long"], ["git", "sim.not-yet", "git"], ["git --version", "sim.not-yet", "--version"]]) {
    const w = fresh(); const before = snapshot(w); const r = run(w, line);
    assert.equal(r.code, 2, line); assert.equal(r.err, err, line); assert.equal(r.lines.length, 1, line); assert.equal(r.lines[0].kind, "note", line);
    assert.ok(text(r).includes(says), line); w.clock -= 60; assert.equal(snapshot(w), before, line);
  }
});

test("an unknown git command gets git's own words", () => {
  for (const word of ["frobnicate", "constructor", "__proto__", "toString"]) {
    const r = run(fresh(), "git " + word);
    assert.equal(r.code, 1); assert.equal(r.err, "git.unknown-command"); assert.equal(r.lines[0].kind, "err");
    assert.equal(text(r), `git: '${word}' is not a git command. See 'git --help'.`);
  }
});

test("every command moves the clock one minute, even a failed one", () => {
  const w = fresh(); run(w, "git status"); run(w, "git nope"); assert.equal(w.clock, 1797552000 + 240);
});

test("the engine never throws, even on a broken world", () => {
  const w = fresh(); delete w.repos.laptop.work.index; const r = run(w, "git status");
  assert.equal(r.code, 70); assert.equal(r.err, "sim.crash"); assert.equal(r.lines[0].kind, "note");
  assert.equal(run(fresh(), 42).err, "sim.unknown-command");
  assert.equal(run(fresh(), undefined).code, 0);
});

test("events say what moved", () => {
  const w = fresh(); act(w, { type: "edit", path: "README.md", text: "x\n" });
  assert.deepEqual(run(w, "git add README.md").events, [{ type: "staged", repo: "laptop", paths: ["README.md"] }]);
  assert.deepEqual(run(w, "git restore --staged README.md").events, [{ type: "unstaged", repo: "laptop", paths: ["README.md"] }]);
  assert.deepEqual(run(w, "git restore README.md").events, [{ type: "files", repo: "laptop", paths: ["README.md"] }]);
  assert.deepEqual(run(w, "git status").events, []);
});

test("status marks staged text as added and the rest as removed", () => {
  const w = fresh(); act(w, { type: "edit", path: "README.md", text: "x\n" }); run(w, "git add ."); act(w, { type: "edit", path: "n.txt", text: "n\n" });
  const tones = (needle) => run(w, "git status").lines.flatMap((l) => l.spans).find((s) => s.text.includes(needle)).tone;
  assert.equal(tones("README.md"), "added"); assert.equal(tones("n.txt"), "removed");
  const short = run(w, "git status -s").lines.map((l) => l.spans.map((s) => s.tone ?? "-").join(""));
  assert.deepEqual(short, ["added-", "removed-"]);
});

test("a path with a wildcard in quotes is a simulator limit", () => {
  assert.equal(run(fresh(), "git add '*.md'").err, "sim.not-supported");
});

test("spaces and dashes pasted from a web page get a note that names them", () => {
  const cases = [["git\u00a0status", "sim.odd-space", "U+00A0"], ["git log\u3000--oneline", "sim.odd-space", "U+3000"], ["git status\u2009", "sim.odd-space", "U+2009"],
    ["git commit \u2014amend -m x", "sim.odd-dash", "\u2014"], ["git log \u2013\u2013oneline", "sim.odd-dash", "\u2013"], ["git log \u2212n 1", "sim.odd-dash", "\u2212"]];
  for (const [line, err, named] of cases) {
    const w = fresh(); const before = snapshot(w);
    const r = run(w, line);
    assert.equal(r.err, err, line); assert.ok(text(r).includes(named), `${line}: ${text(r)}`);
    w.clock -= 60; assert.equal(snapshot(w), before, line);
  }
  const w = fresh(); act(w, { type: "edit", path: "README.md", text: "changed\n" });
  assert.equal(run(w, 'git commit -am "Fix \u2014 the\u00a0typo"').code, 0); // inside quotes they are just text
  assert.ok(text(run(w, "git log -n 1")).includes("    Fix \u2014 the\u00a0typo"));
});
