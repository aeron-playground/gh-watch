import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld, exec, snapshot } from "./helpers/sim.mjs";
import { CLONED, GITHUB, SEED, text } from "./helpers/seed.mjs";

const same = (w, before) => assert.equal(snapshot(w).replace(/"clock":\d+/, ""), before.replace(/"clock":\d+/, ""));
const ids = (w, slug) => Object.keys(w.repos[slug].commits).sort();

test("forking copies the project, and forking twice changes nothing", () => {
  const w = createWorld(GITHUB);
  const r = exec(w, "gh repo fork lumen-dev/lumen");
  assert.equal(r.code, 0); assert.match(text(r), /Created fork you\/lumen/);
  assert.deepEqual(w.github.parents, { "you/lumen": "lumen-dev/lumen" });
  assert.deepEqual(w.repos["you/lumen"].refs, w.repos["lumen-dev/lumen"].refs); assert.deepEqual(ids(w, "you/lumen"), ids(w, "lumen-dev/lumen"));
  assert.deepEqual(r.events.filter((e) => e.type === "place"), [{ type: "place", repo: "you/lumen", how: "fork" }]);
  assert.equal(r.events.filter((e) => e.type === "commit").length, 0); // the transfer shows the copied commits
  const before = snapshot(w), again = exec(w, "gh repo fork lumen-dev/lumen");
  assert.equal(again.code, 0); assert.match(text(again), /already exists/); same(w, before);
});

test("clone sends a place event and one transfer with every commit, and no commit events", () => {
  const w = createWorld(GITHUB);
  exec(w, "gh repo fork lumen-dev/lumen");
  const r = exec(w, "git clone https://github.com/you/lumen.git");
  assert.equal(r.code, 0); assert.equal(text(r), "Cloning into 'lumen'...");
  assert.deepEqual(r.events.filter((e) => e.type === "place"), [{ type: "place", repo: "laptop", how: "clone" }]);
  const t = r.events.filter((e) => e.type === "transfer");
  assert.equal(t.length, 1); assert.equal(t[0].from, "you/lumen"); assert.equal(t[0].to, "laptop"); assert.equal(t[0].ids.length, 3);
  t[0].ids.slice(1).forEach((id, i) => assert.deepEqual(w.objects[id].parents, [t[0].ids[i]])); // oldest first
  assert.equal(r.events.filter((e) => e.type === "commit").length, 0);
  assert.equal(w.cwd, "/home/you"); // clone does not move the shell
});

test("clone refuses what git refuses, and what the simulator cannot do", () => {
  const w = createWorld(GITHUB), before = snapshot(w);
  const r = exec(w, "git clone https://github.com/lumen-dev/lumne.git");
  assert.equal(r.code, 128);
  assert.equal(text(r), "Cloning into 'lumne'...\nremote: Repository not found.\nfatal: repository 'https://github.com/lumen-dev/lumne.git/' not found");
  assert.equal(exec(w, "git clone https://gitlab.com/lumen-dev/lumen.git").err, "sim.not-supported");
  assert.equal(exec(w, "git clone https://github.com/lumen-dev/lumen.git code").err, "sim.not-supported");
  assert.equal(exec(w, "git clone").err, "sim.not-supported");
  same(w, before);
  exec(w, "git clone https://github.com/lumen-dev/lumen.git");
  const twice = exec(w, "git clone https://github.com/lumen-dev/lumen.git");
  assert.equal(twice.code, 128); assert.equal(text(twice), "fatal: destination path 'lumen' already exists and is not an empty directory.");
  exec(w, "cd lumen");
  assert.equal(exec(w, "git clone https://github.com/lumen-dev/lumen.git").err, "sim.not-supported");
});

test("gh knows who you are, and says what it does not know", () => {
  const w = createWorld(GITHUB);
  assert.match(text(exec(w, "gh auth status")), /Logged in to github.com account you/);
  assert.equal(exec(w, "gh").err, "sim.not-supported");
  assert.equal(exec(w, "gh repo fork mira/other").err, "gh.not-found");
  assert.equal(exec(w, "gh repo fork").err, "gh.no-repo"); // outside the project, gh cannot tell which one
  assert.equal(exec(w, "gh frob").code, 1);
});

test("git clone checks the folder before the address, as git does", () => {
  const w = createWorld(SEED); exec(w, "cd ..");
  assert.equal(exec(w, "git clone https://github.com/you/lumen.git").code, 128);
});

test("the cloned start can still fork again without harm", () => {
  const w = createWorld(CLONED), before = snapshot(w);
  assert.match(text(exec(w, "gh repo fork lumen-dev/lumen")), /already exists/); same(w, before);
});

test("gh repo clone takes a bare name as one of yours, and adds upstream for a fork", () => {
  const w = createWorld(GITHUB);
  exec(w, "gh repo fork lumen-dev/lumen");
  const r = exec(w, "gh repo clone lumen");
  assert.equal(r.code, 0); assert.match(text(r), /upstream/);
  assert.deepEqual(w.repos.laptop.remotes, { origin: "https://github.com/you/lumen.git", upstream: "https://github.com/lumen-dev/lumen.git" });
  assert.equal(r.events.filter((e) => e.type === "transfer").length, 1); // upstream brought nothing new
});

test("a new fork stays when its --clone fails, as on GitHub", () => {
  const w = createWorld(GITHUB);
  exec(w, "git clone https://github.com/lumen-dev/lumen.git");
  const r = exec(w, "gh repo fork lumen-dev/lumen --clone");
  assert.equal(r.err, "clone.exists");
  assert.match(text(r), /Created fork you\/lumen/);
  assert.ok(w.repos["you/lumen"], "the fork is made before the clone runs");
  assert.equal(exec(w, "gh repo fork lumen-dev/lumen").code, 0);
});
