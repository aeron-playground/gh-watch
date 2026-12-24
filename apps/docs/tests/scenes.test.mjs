// The starting points of the playground, and how the store moves between them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { at, head, laptop, myPr, original, own, stateOf, tidy } from "../src/learn/lessons/checks.ts";
import { now, ownInputs, play, stepOf } from "../src/learn/runner.ts";
import { CLONED, SCENES, again, ask, copied, enter, openPlayground, savedWorld } from "../src/learn/scenes.ts";
import { createStore } from "../src/learn/store.ts";

const KEY = "gh-watch:learn";
const more = async () => { await import("@gh-watch/git-sim/later"); return import("@gh-watch/git-sim/help"); };
const memory = (start = {}) => { const m = new Map(Object.entries(start)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
const notes = (s) => s.rows.filter((r) => r.kind === "note").map((r) => r.spans.map((x) => x.text).join(""));
const saved = (st) => JSON.parse(st.getItem(KEY)).lessons;
const put = (st, change) => { const all = JSON.parse(st.getItem(KEY)); change(all.lessons.playground); st.setItem(KEY, JSON.stringify(all)); };
const open = (st = memory(), from) => openPlayground(st, more, from);
const scene = (id) => SCENES.find((s) => s.scene === id);
const same = (a, b) => assert.deepEqual(now(a.play).v, typeof b === "string" ? JSON.parse(b) : b);
const seen = (s) => JSON.stringify(now(s.play).v);
const showMe = async (s) => { for (const i of ownInputs(s.play)) { if (typeof i === "string") await s.run(i); else s.act(i); } };

// This one comes first: once the second part is here, it stays for the whole file.
test("a saved scene opens before the second download is here", async () => {
  const st = memory(JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", `
    import { SCENES, enter, openPlayground } from "./src/learn/scenes.ts";
    const m = new Map(), more = async () => { await import("@gh-watch/git-sim/later"); return import("@gh-watch/git-sim/help"); };
    const s = await openPlayground({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }, more);
    await enter(s, SCENES.find((x) => x.scene === "conflict"));
    console.log(JSON.stringify(Object.fromEntries(m)));`], { cwd: new URL("..", import.meta.url), encoding: "utf8" })));
  const s = await openPlayground(st, () => Promise.reject(new Error("offline")));
  assert.equal(s.play.lesson.scene, "conflict");
  assert.equal(stateOf(now(s.play), "README.md"), "UU");
  const was = seen(s);
  await enter(s, scene("pr")); // this one needs the download
  assert.equal(seen(s), was);
  assert.match(notes(s).at(-1), /did not load.* or reload the page\.$/);
});

test("of two starts that wait for the download, the last press wins", () => {
  const out = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", `
    import { SCENES, enter, openPlayground } from "./src/learn/scenes.ts";
    let open; const gate = new Promise((ok) => { open = ok; });
    const more = async () => { await gate; await import("@gh-watch/git-sim/later"); return import("@gh-watch/git-sim/help"); };
    const s = await openPlayground(null, more), to = (id) => enter(s, SCENES.find((x) => x.scene === id)), out = [];
    const first = to("pr"), second = to("conflict");
    open(); await first; await second;
    out.push(s.play.lesson.scene, ...s.rows.map((r) => r.spans[0].text));
    console.log(JSON.stringify(out));`], { cwd: new URL("..", import.meta.url), encoding: "utf8" }));
  assert.deepEqual(out, ["conflict", "One moment, this start is still loading.", "One moment, this start is still loading.", "A new start: A conflict. Undo takes you back."]);
});

test("each scene is what its name says", async () => {
  await more();
  assert.deepEqual(SCENES.map((s) => [s.scene, s.title]), [["empty", "Nothing yet"], ["cloned", "Just cloned"], ["branch", "A branch"], ["behind", "Behind"], ["pr", "An open PR"], ["conflict", "A conflict"]]);
  const of = (id) => now(play(scene(id))), main = (n) => at(original(n), "main");
  for (const s of SCENES) {
    assert.equal(s.id, "playground");
    assert.match(s.steps[0].text, /^[A-Z].*\.$/, s.scene); // its tooltip
  }
  assert.equal(laptop(of("empty")), undefined);
  assert.equal(of("empty").v.repos.length, 1);
  assert.equal(laptop(of("cloned")).head.branch, "main");
  for (const id of ["branch", "behind", "pr"]) {
    const n = of(id);
    assert.equal(laptop(n).head.branch, n.branch, id);
    assert.notEqual(n.branch, "main");
    assert.equal(own(n).length, 2, id);
    assert.ok(tidy(n), id);
  }
  assert.equal(at(laptop(of("branch")), "main"), main(of("branch")));
  const behind = of("behind");
  assert.equal(original(behind).commits.length - laptop(behind).commits.filter((c) => !own(behind).includes(c.id)).length, 2);
  assert.equal(myPr(of("pr")).state, "open");
  assert.equal(at(laptop(of("pr")), `origin/${of("pr").branch}`), head(of("pr")));
  const conflict = of("conflict");
  assert.equal(stateOf(conflict, "README.md"), "UU");
  assert.equal(laptop(conflict).op.kind, "merge");
});

test("a scene has no goal: nothing is won, and nothing is counted", async () => {
  const s = await open();
  for (let i = 0; i < 5; i++) await s.run("git nonsense");
  assert.equal(s.play.won, null);
  assert.deepEqual(s.play.ran, []);
});

test("a copy of a lesson is equal, and playing in it leaves the lesson as it was, byte for byte", async () => {
  const st = memory(), lesson = await createStore(FIRST, st, more);
  while (stepOf(lesson.play).id !== "review") { await showMe(lesson); await lesson.next(); }
  await lesson.run("git log --oneline");
  const before = JSON.stringify(saved(st)[FIRST.id]), s = await open(st, FIRST.id);
  same(s, now(lesson.play).v);
  assert.equal(s.canUndo(), false); // the first visit has nothing to go back to
  assert.equal(notes(s).at(-1), "This is a copy of your lesson. Nothing you do here changes the lesson.");
  for (const line of ["git switch main", "git branch -D fix-typo", "rm README.md", "git add .", 'git commit -m "Gone"', "git push origin main", "git push -f origin main", "cd ~", "rm -r lumen", "help"]) await s.run(line);
  assert.equal(JSON.stringify(saved(st)[FIRST.id]), before);
  const back = await createStore(FIRST, st, more);
  same(back, now(lesson.play).v);
  const work = seen(s);
  same(await open(st, FIRST.id), work); // a later visit opens what was left
  await copied(s, savedWorld(FIRST.id, st)); // and the button copies the lesson again
  same(s, now(lesson.play).v);
  s.undo();
  same(s, work);
});

test("a visit from a lesson that has no usable world opens Just cloned", async () => {
  for (const from of [FIRST.id, "nonsense", "__proto__", "", null]) {
    const s = await open(memory(), from);
    assert.equal(s.play.lesson, CLONED);
    assert.deepEqual(s.rows, []);
  }
});

test("two pages on one disk keep both entries", async () => {
  const st = memory(), a = await createStore(CONFLICTS, st, more), b = await open(st);
  await a.run("git status");
  await b.run("git switch -c mine");
  await a.run("git log");
  assert.deepEqual(Object.keys(saved(st)).sort(), ["conflicts", "playground"]);
  same(await createStore(CONFLICTS, st, more), now(a.play).v);
  same(await open(st), now(b.play).v);
});

test("no copy comes from an entry that is missing, broken or from another engine", async () => {
  const st = memory(), a = await createStore(FIRST, st, more);
  assert.equal(savedWorld(FIRST.id, st), null);
  assert.equal(savedWorld(FIRST.id, null), null);
  await showMe(a);
  assert.ok(savedWorld(FIRST.id, st));
  for (const [key, value] of [["engine", -1], ["world", "{"], ["world", "{}"], ["world", 7], ["objects", {}], ["objects", null]]) {
    const all = JSON.parse(st.getItem(KEY));
    all.lessons[FIRST.id][key] = value;
    assert.equal(savedWorld(FIRST.id, memory({ [KEY]: JSON.stringify(all) })), null, `${key}: ${JSON.stringify(value)}`);
  }
  for (const id of ["nonsense", "__proto__", "constructor"]) assert.equal(savedWorld(id, st), null);
});

test("Undo takes back 100 commands, every change of scene, and other people by name", async () => {
  const s = await open(), start = seen(s);
  assert.equal(s.undo(), false);
  for (let i = 0; i < 100; i++) await s.run(`git branch b${i}`);
  const hundred = seen(s);
  await enter(s, scene("branch"));
  assert.equal(notes(s).at(-1), "A new start: A branch. Undo takes you back.");
  const second = seen(s);
  s.act({ type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "News", files: { "a.md": "a\n" } }, "Jonas's push");
  await enter(s, scene("empty"));
  assert.equal(s.play.lesson.scene, "empty");
  assert.ok(s.undo());
  assert.equal(notes(s).at(-1), "Undo: took back the new start.");
  assert.equal(s.play.lesson.scene, "branch");
  assert.ok(s.undo());
  assert.equal(notes(s).at(-1), "Undo: took back Jonas's push");
  same(s, second);
  s.undo();
  same(s, hundred);
  assert.equal(s.play.lesson.scene, "cloned");
  for (let i = 0; i < 100; i++) assert.ok(s.undo(), `undo ${i}`);
  same(s, start);
  assert.equal(s.canUndo(), false);
});

test("starting over goes back to where the scene began, and Undo brings your work back", async () => {
  const st = memory(), lesson = await createStore(FIRST, st, more);
  await showMe(lesson);
  const s = await open(st, FIRST.id), start = seen(s);
  await s.run("cd lumen && git switch -c mine");
  const work = seen(s);
  await again(s);
  same(s, start);
  assert.equal(notes(s).at(-1), "A new start: Your lesson. Undo takes you back.");
  s.undo();
  same(s, work);
});

test("after clear, a new start still has a way back, also after a reload", async () => {
  const from = memory(), lesson = await createStore(FIRST, from, more);
  await showMe(lesson);
  const ways = { scene: (s) => enter(s, scene("branch")), over: again, copy: (s) => copied(s, savedWorld(FIRST.id, from)) };
  for (const [name, go] of Object.entries(ways)) for (const reload of [false, true]) {
    const st = memory(), at = `${name}, ${reload ? "after a reload" : "in one visit"}`;
    let s = await open(st);
    for (const line of ["git switch -c mine", "echo hi > work.md && git add . && git commit -m work", "clear"]) await s.run(line);
    if (reload) s = await open(st);
    const work = seen(s);
    await go(s);
    assert.match(notes(s).at(-1), / Undo takes you back\.$/, at);
    assert.ok(s.undo(), at);
    same(s, work);
  }
});

test("clear and a reload keep the chosen start", async () => {
  const st = memory(), a = await open(st);
  await enter(a, scene("conflict"));
  await a.run("clear");
  const b = await open(st);
  assert.equal(b.play.lesson.scene, "conflict");
  assert.deepEqual(b.rows, []);
  await b.run("git status");
  assert.equal(saved(st).playground.scene, "conflict");
});

test("a reload keeps the scene, the world and the terminal", async () => {
  const st = memory(), a = await open(st);
  const lesson = memory(), l = await createStore(FIRST, lesson, more);
  await showMe(l);
  for (const go of [() => enter(a, scene("pr")), () => copied(a, savedWorld(FIRST.id, lesson))]) {
    await go();
    await a.run("git status");
    const b = await open(st);
    assert.equal(b.play.lesson, a.play.lesson);
    same(b, now(a.play).v);
    assert.deepEqual(b.rows, a.rows);
  }
});

test("a playground from another engine opens its scene again and says why", async () => {
  for (const [from, to] of [["pr", "pr"], ["yours", "cloned"], ["gone", "cloned"]]) {
    const st = memory(), a = await open(st);
    await enter(a, scene("pr"));
    await a.run("git switch main");
    put(st, (p) => { p.engine = -1; p.scene = from; });
    const b = await open(st);
    assert.equal(b.play.lesson.scene, to, from);
    same(b, now(play(scene(to))).v);
    assert.deepEqual(notes(b), ["The simulator got an update, so the playground starts again here."]);
  }
});

test("a link that asks for a start opens it, when there is no work to lose", async () => {
  const st = memory(), s = await open(st);
  assert.equal(await ask(s, "conflict"), true);
  assert.equal(s.play.lesson, scene("conflict"));
  assert.deepEqual(notes(s), ["A new start: A conflict."]);
  assert.equal(s.canUndo(), false);
  const later = await open(st); // the next visit, from another page
  await later.run("git merge --abort");
  later.undo();
  assert.equal(await ask(later, "pr"), true);
  assert.equal(later.play.lesson, scene("pr"));
  later.undo();
  assert.equal(later.play.lesson, scene("conflict"));
});

test("a link that asks for a start never takes the place of your work", async () => {
  const st = memory(), first = await open(st);
  await enter(first, scene("branch"));
  await first.run("git switch -c mine");
  const was = seen(first), s = await open(st), rows = s.rows.length;
  assert.equal(await ask(s, "branch"), true); // the same start: go on, without a word
  assert.equal(s.rows.length, rows);
  assert.equal(await ask(s, "conflict"), true);
  assert.equal(s.play.lesson, scene("branch"));
  assert.equal(seen(s), was);
  assert.match(notes(s).at(-1), /^Your work is kept\. New start: press "A conflict"\.$/);
  assert.equal(seen(await open(st)), was);
});

test("a link that asks for a made-up start changes nothing", async () => {
  const s = await open();
  for (const id of [null, "", "nonsense", "__proto__", "yours"]) assert.equal(await ask(s, id), true);
  assert.equal(s.play.lesson, CLONED);
  assert.equal(s.rows.length, 0);
});

test("a start that a link asks for has no word about loading, because the page shows it only when it is ready", () => {
  const out = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", `
    import { ask, openPlayground } from "./src/learn/scenes.ts";
    const s = await openPlayground(null, async () => { await import("@gh-watch/git-sim/later"); return import("@gh-watch/git-sim/help"); });
    console.log(JSON.stringify([await ask(s, "conflict"), ...s.rows.map((r) => r.spans[0].text)]));`], { cwd: new URL("..", import.meta.url), encoding: "utf8" }));
  assert.deepEqual(out, [true, "A new start: A conflict."]);
});

test("a start that does not load says so, and the link stays good for a reload", () => {
  const out = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", `
    import { ask, openPlayground } from "./src/learn/scenes.ts";
    const s = await openPlayground(null, () => Promise.reject(new Error("offline")));
    console.log(JSON.stringify([await ask(s, "conflict"), s.play.lesson.scene, s.rows.at(-1).spans[0].text]));`], { cwd: new URL("..", import.meta.url), encoding: "utf8" }));
  assert.deepEqual(out.slice(0, 2), [false, "cloned"]);
  assert.match(out[2], /did not load/);
});

test("a broken playground opens Just cloned", async () => {
  for (const [key, value] of [["world", "{"], ["objects", {}], ["rows", 3], ["scene", "nonsense"], ["scene", { a: 1 }], ["step", 9], ["start", null]]) {
    const st = memory(), a = await open(st);
    await enter(a, scene("branch"));
    put(st, (p) => { p[key] = value; });
    const b = await open(st);
    if (key !== "scene") same(b, now(play(CLONED)).v);
    assert.equal(b.play.lesson.scene, "cloned", key);
    assert.equal((await b.run("git status")).code, 0, key);
  }
});

test("saved says whether the browser keeps your work", async () => {
  const s = await open();
  await s.run("git status");
  assert.equal(s.saved(), true);
  const full = await open({ getItem: () => null, setItem() { throw new Error("full"); } });
  await full.run("git status");
  assert.equal(full.saved(), false);
});
