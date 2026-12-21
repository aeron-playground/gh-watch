import { test } from "node:test";
import assert from "node:assert/strict";
import { act, createWorld, exec, headId, snapshot, view } from "./helpers/sim.mjs";
import { garbage, nextInput, rng, WALK_SEED } from "./helpers/walk.mjs";

const KINDS = ["merge", "rebase", "cherry-pick", "revert"];

// Every name points at a commit the repo has, and every object it needs is in the store.
function checkWorld(w) {
  const store = w.objects;
  const is = (id, type, what) => assert.equal(store[id] && store[id].type, type, `${what} ${id} is not a ${type} in the store`);
  for (const [name, repo] of Object.entries(w.repos)) {
    const has = (id, what) => assert.ok(Object.hasOwn(repo.commits, id), `${name}: ${what} ${id} is not a commit of the repo`);
    has(headId(repo), "HEAD");
    for (const [ref, id] of Object.entries(repo.refs)) has(id, ref);
    for (const id of Object.keys(repo.commits)) {
      is(id, "commit", "commit"); is(store[id].tree, "tree", "tree of");
      for (const p of store[id].parents) has(p, `parent of ${id}:`);
    }
    if (!repo.work) continue;
    for (const [p, e] of Object.entries(repo.work.index)) for (const k of ["id", "base", "ours", "theirs"]) if (e[k]) is(e[k], "blob", `${p} ${k}`);
    for (const id of repo.work.stash) has(id, "stash entry");
    if (repo.work.op) assert.ok(KINDS.includes(repo.work.op.kind), `unknown op ${repo.work.op.kind}`);
  }
}

// The ref and head events turn the old names into the new ones.
function checkEvents(before, events, w) {
  for (const [name, repo] of Object.entries(w.repos)) {
    const was = before.repos[name], refs = { ...was.refs };
    let head = was.head;
    for (const e of events.filter((e) => e.repo === name)) {
      if (e.type === "ref") { if (e.to) refs[e.name] = e.to; else delete refs[e.name]; }
      if (e.type === "head") { assert.equal(e.from, head); head = e.to; }
    }
    assert.deepEqual(refs, repo.refs); assert.equal(head, repo.head);
    const brought = events.filter((e) => e.type === "transfer" && e.to === name).flatMap((e) => e.ids); // a transfer shows the commits it brought
    const made = [...events.filter((e) => e.type === "commit" && e.repo === name).map((e) => e.id), ...brought].sort(); // exactly the new commits
    assert.deepEqual(made, Object.keys(repo.commits).filter((id) => !Object.hasOwn(was.commits, id)).sort());
  }
}

test("20,000 random commands never break the world", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const r = rng(seed); const w = createWorld(WALK_SEED);
    for (let n = 0; n < 1000; n++) {
      const input = r.next() < 0.1 ? garbage(r) : nextInput(r, w, n); const before = JSON.parse(snapshot(w));
      const res = typeof input === "string" ? exec(w, input) : act(w, input);           // must not throw
      assert.notEqual(res.err, "sim.crash", `seed ${seed} step ${n}: ${JSON.stringify(input)}`);
      assert.equal(res.code !== 0, res.err !== undefined); checkWorld(w); checkEvents(before, res.events, w); view(w);
      if (n % 50 === 0) assert.deepEqual(JSON.parse(JSON.stringify(w)), w);
    }
  }
});
test("a saved and loaded world goes on the same way", () => {
  const r1 = rng(7), r2 = rng(7); const a = createWorld(WALK_SEED); let b = createWorld(WALK_SEED);
  for (let n = 0; n < 400; n++) {
    const i1 = nextInput(r1, a, n), i2 = nextInput(r2, b, n); assert.deepEqual(i1, i2);
    const ra = typeof i1 === "string" ? exec(a, i1) : act(a, i1); const rb = typeof i2 === "string" ? exec(b, i2) : act(b, i2);
    assert.deepEqual(ra, rb); if (n % 25 === 0) b = JSON.parse(JSON.stringify(b));
  }
});
test("a session of 1,000 commands stays fast and small", () => {
  const r = rng(3); const w = createWorld(WALK_SEED); const times = [];
  for (let n = 0; n < 1000; n++) { const i = nextInput(r, w, n); const t = performance.now(); typeof i === "string" ? exec(w, i) : act(w, i); view(w); times.push(performance.now() - t); }
  times.sort((x, y) => x - y); assert.ok(times[500] < 5, `median ${times[500]} ms`); assert.ok(JSON.stringify(w).length < 1_500_000);
});
