import { test } from "node:test";
import assert from "node:assert/strict";
import "@gh-watch/git-sim/later";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { PADL, ROOMY, TIGHT, boardPlan, depths, edge, gapFor, keyOf, picture, tagsOf, visible } from "../src/learn/graph.ts";
import { next, now, ownInputs, play, put, stepOf } from "../src/learn/runner.ts";

const wide = (t) => Math.min(8 * t.name.length + 24, 240);
const nth = (id) => FIRST.steps.findIndex((s) => s.id === id);
const place = (v, p) => v.repos.find((r) => r.place === p);
const liveOf = (v) => new Set((place(v, "laptop")?.commits ?? []).filter((c) => c.live).map((c) => c.id));
const NONE = new Set();
// A made-up place: commits as "id<parent,parent", labels as "name@id".
const repo = (commits, labels, head) => ({
  place: "laptop", name: "laptop", title: "", files: [], stash: 0,
  commits: commits.map((c) => { const [id, ps] = c.split("<"); return { id, parents: ps ? ps.split(",") : [], live: true, mine: false, subject: id, by: "", time: 0 }; }),
  labels: labels.map((l) => { const [name, id] = l.split("@"); return { name, id, kind: name.includes("/") ? "remote" : "local" }; }), head,
});
const draw = (r, o = {}) => picture(r, r.commits.map((c) => c.id), depths({ repos: [r] }), { gap: 80, width: 600, sizes: ROOMY, wide, next: false, ...o });

// Every box in a picture: dots and labels. Two boxes must never share a point.
function boxes(r, p, sizes, w = wide) {
  const out = [...p.dots].map(([id, d]) => ({ what: `dot ${id}`, a: d.x - sizes.r, b: d.x + sizes.r, c: d.y - sizes.r, d: d.y + sizes.r }));
  for (const t of tagsOf(r)) { const q = p.tags.get(keyOf(t)); if (q) out.push({ what: `label ${t.name}`, a: q.x, b: q.x + w(t), c: q.y, d: q.y + sizes.th }); }
  if (p.next) out.push({ what: "next", a: p.next.x - sizes.r, b: p.next.x + sizes.r, c: p.next.y - sizes.r, d: p.next.y + sizes.r });
  return out;
}
function check(r, p, sizes, w) {
  const all = boxes(r, p, sizes, w);
  for (const b of all) {
    assert.ok([b.a, b.b, b.c, b.d].every(Number.isFinite), b.what);
    assert.ok(b.a >= 0 && b.c >= 0 && b.b <= p.width && b.d <= p.height, `${b.what} leaves the picture ${JSON.stringify([b, p.width, p.height])}`);
  }
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const s = all[i], t = all[j];
    assert.ok(s.b <= t.a || t.b <= s.a || s.d <= t.c || t.d <= s.c, `${s.what} is on ${t.what}`);
  }
}

test("the same commit is in the same column in every place", () => {
  const v = now(play(FIRST, nth("rebase"))).v, all = boardPlan(v, { keep: NONE, room: 900, sizes: ROOMY, wide });
  const x = new Map();
  for (const p of all.values()) for (const [id, d] of p.dots) { assert.equal(x.get(id) ?? d.x, d.x); x.set(id, d.x); }
  assert.equal(all.size, 3);
  assert.equal(new Set([...all.values()].map((p) => p.width)).size, 1);
});

test("main is the top row, and a branch gets its own row", () => {
  const p = draw(repo(["a", "b<a", "c<b", "d<b", "e<d"], ["fix@e", "main@c"], { branch: "fix", id: "e" }));
  const y = (id) => p.dots.get(id).y;
  assert.deepEqual([y("b"), y("c")], [y("a"), y("a")]);
  assert.equal(y("d"), y("e"));
  assert.ok(y("d") > y("a"));
  assert.deepEqual([p.dots.get("a").x, p.dots.get("e").x], [PADL, PADL + 3 * 80]);
});

for (const sizes of [ROOMY, TIGHT]) {
  test(`labels never overlap: 1 to 6 of them, 40 to 350 wide (${sizes === ROOMY ? "roomy" : "tight"})`, () => {
    for (let n = 1; n <= 6; n++) for (const w of [40, 90, 170, 260, 350]) for (const at of ["a", "b", "c", "e"]) for (const staged of [false, true]) {
      const names = Array.from({ length: n }, (_, i) => `b${i}@${i % 2 ? at : "c"}`);
      const r = repo(["a", "b<a", "c<b", "d<b", "e<d", "m<c,e"], ["main@m", ...names], { branch: "b0", id: "c" });
      check(r, draw(r, { sizes, wide: () => w, next: staged }), sizes, () => w);
    }
  });
}

test("the branch you are on comes first among the labels, then yours, then the remotes", () => {
  const r = repo(["a"], ["main@a", "zed@a", "origin/main@a", "upstream/main@a"], { branch: "zed", id: "a" }), p = draw(r);
  const at = (t) => p.tags.get(keyOf(t)); // the first line is the lowest one, right above the dot
  assert.deepEqual(tagsOf(r).sort((s, t) => at(t).y - at(s).y || at(s).x - at(t).x).map((t) => t.name), ["zed", "main", "origin/main", "upstream/main"]);
  assert.deepEqual(tagsOf({ ...r, head: { id: "a" } }).filter((t) => t.kind === "head").map((t) => [t.name, t.id, t.here]), [["HEAD", "a", true]]);
  assert.equal(tagsOf({ ...r, place: "fork" }).some((t) => t.here), false);
});

test("a merged tip keeps its label under the line", () => {
  const p = draw(repo(["a", "b<a", "c<a", "m<b,c"], ["main@m", "fix@c"], { branch: "main", id: "m" }));
  assert.ok(p.tags.get("local:fix").y > p.dots.get("c").y);
  assert.ok(p.tags.get("local:fix").x > p.dots.get("c").x);
});

test("the next commit circle sits after the tip, or under it when the place is taken", () => {
  const free = draw(repo(["a", "b<a"], ["main@b"], { branch: "main", id: "b" }), { next: true });
  assert.deepEqual([free.next.x, free.next.y, free.next.from], [free.dots.get("b").x + 80, free.dots.get("b").y, "b"]);
  const taken = draw(repo(["a", "b<a"], ["main@b", "old@a"], { branch: "old", id: "a" }), { next: true });
  assert.ok(taken.next.y > taken.dots.get("a").y);
  assert.equal(draw(repo(["a"], ["main@a"], { branch: "main", id: "a" })).next, null);
});

test("a line leaves its parent at once, and a merge's second line arrives late", () => {
  assert.equal(edge({ x: 0, y: 0 }, { x: 160, y: 50 }, 80, false), "M0 0L0 0C40 0 40 50 80 50L160 50");
  assert.equal(edge({ x: 0, y: 50 }, { x: 160, y: 50 }, 80, false), "M0 50H160"); // one row needs no curve
  assert.equal(edge({ x: 0, y: 50 }, { x: 160, y: 0 }, 80, true), "M0 50L80 50C120 50 120 0 160 0L160 0");
});

test("the columns get closer when there are many, within limits", () => {
  assert.equal(gapFor(2000, 5), 124);
  assert.equal(gapFor(400, 30), 66);
  assert.equal(gapFor(900, 1), gapFor(900, 4)); // a short history does not spread out
});

test("old copies stay while the fork has them, and leave after the step", () => {
  const p = play(FIRST, nth("rebase")), old = now(p).v.repos.at(-1).commits.slice(-4).filter((c) => c.mine).map((c) => c.id);
  const shown = (keep) => old.map((id) => visible(now(p).v, "laptop", keep).includes(id));
  const go = () => { for (const i of ownInputs(p)) put(p, i); };
  assert.equal(old.length, 2);
  go(); // rebase: the fork still has the old copies
  assert.deepEqual(shown(NONE), [true, true]);
  next(p); go(); next(p);
  const keep = new Set(visible(now(p).v, "laptop", NONE));
  go(); // the force push: the fork lets them go
  assert.deepEqual([shown(keep), shown(NONE)], [[true, true], [false, false]]);
});

test("every step of the lesson can be drawn, and nothing overlaps", () => {
  const p = play(FIRST);
  for (let i = 0; i < 21; i++) {
    const keep = liveOf(now(p).v);
    for (const input of [null, ...ownInputs(p)]) {
      if (input) put(p, input);
      const { v } = now(p);
      for (const sizes of [ROOMY, TIGHT]) for (const room of [500, 900, 1300]) for (const [at, pic] of boardPlan(v, { keep, room, sizes, wide })) check(place(v, at), pic, sizes);
    }
    next(p);
  }
});

const LINES = ["git switch -c b1", "git switch -c a-branch-with-a-very-long-name-that-goes-on-and-on-and-on", "git switch -", "git switch main", "git switch b1", "git switch --detach HEAD~1", "git switch b1 && git merge main", "git merge b1", "git rebase main",
  'git commit --allow-empty -m "One"', 'git commit --allow-empty -m "Two"', "git commit --amend --no-edit", "git reset --hard HEAD~1", "git reset --hard HEAD~3", "git push", "git push -u origin HEAD", "git push --force", "git fetch --all", "git pull",
  "git pull upstream main", "echo a >> README.md && git add .", "touch b.txt && git add .", "git stash", "git stash pop", "git cherry-pick b1", "git revert HEAD --no-edit", "git branch x HEAD~1", "git branch -D b1", "gh pr create --fill", "gh pr merge 1 --squash", "git remote remove origin"];

for (const seed of [1, 2, 3, 4]) {
  test(`300 random commands can be drawn, seed ${seed}`, () => {
    let s = seed * 7919;
    const pick = (list) => list[(s = (s * 48271) % 2147483647) % list.length];
    const p = play(FIRST, 4 + seed * 3), keep = liveOf(now(p).v);
    for (let i = 0; i < 300; i++) {
      put(p, i % 9 === 8 ? { type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: `News ${i}`, files: { "docs/setup.md": `New ${i}\n` } } : pick(LINES));
      const { v } = now(p), sizes = i % 2 ? ROOMY : TIGHT;
      for (const [at, pic] of boardPlan(v, { keep, room: 900, sizes, wide })) check(place(v, at), pic, sizes);
    }
  });
}
