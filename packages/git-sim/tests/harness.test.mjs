import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld, act, changes } from "./helpers/sim.mjs";
import { SEED } from "./helpers/seed.mjs";
import { openReal } from "./helpers/real.mjs";
import { compare, simState, realState } from "./helpers/state.mjs";
import { step, edit, textChecked } from "./helpers/parity.mjs";

test("compare names the field that differs", () => {
  const a = { head: "refs/heads/main", refs: ["refs/heads/main abc"], index: [], files: { "a.txt": "a\n" }, status: [], op: "", stash: [] };
  compare(a, structuredClone(a), "step 0");
  for (const [k, v] of [["head", "x"], ["refs", []], ["index", ["x"]], ["files", {}], ["status", [" M a.txt"]], ["op", "merge"], ["stash", ["x"]]])
    assert.throws(() => compare({ ...a, [k]: v }, a, "step 7"), new RegExp("step 7[\\s\\S]*" + k));
});

test("the real side is shielded from this machine's git settings", () => {
  const real = openReal(SEED);
  try {
    assert.equal(real.run("git config user.name", 0).out, "");
    assert.equal(real.run("git log -1 --format=%an", 0).out.trim(), "Mira Chen");
    assert.equal(real.run("git config diff.renames", 0).out.trim(), "false");
    assert.equal(real.run("git branch --show-current", 0).out.trim(), "main");
  } finally { real.close(); }
});

test("both sides read the same state from the seed", () => {
  const real = openReal(SEED);
  try {
    const sim = simState(createWorld(SEED)); const git = realState(real);
    assert.equal(git.head, "refs/heads/main"); assert.equal(git.refs.length, 1); assert.equal(git.index.length, 4);
    assert.deepEqual(Object.keys(git.files).sort(), ["README.md", "docs/setup.md", "src/router.js", "src/server.js"]);
    assert.deepEqual(sim, git);
  } finally { real.close(); }
});

test("changes lists what git status --short lists", () => {
  const w = createWorld(SEED);
  act(w, { type: "edit", path: "README.md", text: "x\n" }); act(w, { type: "edit", path: "notes/a.txt", text: "a\n" });
  act(w, { type: "edit", path: "notes/b.txt", text: "b\n" }); act(w, { type: "edit", path: "docs/setup.md", text: null });
  assert.deepEqual(changes(w), [{ path: "README.md", x: " ", y: "M" }, { path: "docs/setup.md", x: " ", y: "D" }, { path: "notes/", x: "?", y: "?" }]);
});

test("a step fails when the two sides drift apart", () => {
  const real = openReal(SEED); const w = createWorld(SEED);
  try {
    w.repos.laptop.work.files["README.md"] = "drift\n";
    assert.throws(() => step(w, real, edit("a.txt", "a\n"), "drift"), /files differs/);
  } finally { real.close(); }
});

test("a refused input never reaches the real side", () => {
  const real = openReal(SEED); const w = createWorld(SEED);
  try {
    assert.equal(step(w, real, edit("my file.txt", "x\n"), "refused"), false);
    assert.deepEqual(realState(real).status, []);
  } finally { real.close(); }
});

test("text is compared only with the git the scripts were written against", () => {
  for (const v of ["git version 2.56.1", "git version 2.56.0", "git version 2.56.1.windows.1"]) assert.equal(textChecked(v), true, v);
  for (const v of ["git version 2.57.0", "git version 2.5.6", "git version 2.560.1", ""]) assert.equal(textChecked(v), false, v);
});
