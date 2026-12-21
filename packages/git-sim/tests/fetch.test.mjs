import { test } from "node:test";
import assert from "node:assert/strict";
import { act, createWorld, exec, snapshot } from "./helpers/sim.mjs";
import { CLONED, SETUP, text } from "./helpers/seed.mjs";

const push = (message, line) => ({ type: "push", by: "jonas", repo: "you/lumen", branch: "main", message, files: { "docs/setup.md": SETUP + line + "\n" } });
const same = (w, before) => assert.equal(snapshot(w).replace(/"clock":\d+/, ""), before.replace(/"clock":\d+/, ""));

test("a teammate's push is one commit by them on GitHub, at the world's clock", () => {
  const w = createWorld(CLONED);
  const r = act(w, push("Add a port note", "The port is 8080."));
  assert.equal(r.code, 0);
  const tip = w.repos["you/lumen"].refs["refs/heads/main"], c = w.objects[tip];
  assert.deepEqual(r.events.filter((e) => e.type === "commit"), [{ type: "commit", repo: "you/lumen", id: tip }]);
  assert.equal(c.author.name, "Jonas Weber"); assert.equal(c.author.time, w.clock); assert.equal(c.message, "Add a port note\n");
  assert.equal(w.repos.laptop.refs["refs/remotes/origin/main"] === tip, false); // the laptop learns of it only by fetching
});

test("fetch sends one transfer with the new commits, oldest first", () => {
  const w = createWorld(CLONED);
  act(w, push("One", "one")); act(w, push("Two", "two"));
  const r = exec(w, "git fetch");
  const t = r.events.filter((e) => e.type === "transfer");
  assert.equal(t.length, 1); assert.equal(t[0].from, "you/lumen"); assert.equal(t[0].to, "laptop"); assert.equal(t[0].ids.length, 2);
  assert.deepEqual(w.objects[t[0].ids[1]].parents, [t[0].ids[0]]);
  assert.equal(r.events.filter((e) => e.type === "commit").length, 0);
  assert.equal(text(exec(w, "git fetch")), ""); // nothing new prints nothing
});

test("a push action by someone not in the world, or to a branch that is missing, changes nothing", () => {
  const w = createWorld(CLONED), before = snapshot(w);
  for (const bad of [{ ...push("x", "x"), by: "nobody" }, { ...push("x", "x"), branch: "nope" }, { ...push("x", "x"), repo: "laptop" },
    { ...push("x", "x"), repo: "mira/lumen" }, { ...push("x", "x"), files: {} }, { ...push("x", "x"), files: { "../x": "x" } }, { ...push("", "x") }]) {
    const r = act(w, bad);
    assert.equal(r.err, "sim.bad-action", JSON.stringify(bad));
    same(w, before);
  }
});
