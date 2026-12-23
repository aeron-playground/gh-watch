import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { now, offPath, ownInputs, stepOf } from "../src/learn/runner.ts";
import { createStore } from "../src/learn/store.ts";
import { suggest, tab } from "../src/learn/suggest.ts";

const KEY = "gh-watch:learn";
const more = async () => { await import("@gh-watch/git-sim/later"); return import("@gh-watch/git-sim/help"); };
const memory = (start = {}) => { const m = new Map(Object.entries(start)); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
const text = (r) => r.spans.map((s) => s.text).join("");
const lines = (s, kind) => s.rows.filter((r) => !kind || r.kind === kind).map(text);
const showMe = async (s) => { for (const i of ownInputs(s.play)) { if (typeof i === "string") await s.run(i); else s.act(i); } };
const upTo = async (s, id) => { while (stepOf(s.play).id !== id) { await showMe(s); await s.next(); } };
const saved = (st) => JSON.parse(st.getItem(KEY));
const put = (st, change) => { const all = saved(st); change(all.lessons[FIRST.id], all); st.setItem(KEY, JSON.stringify(all)); };
const RERUN = /played again/;

// Runs code in a new process, where the second part of the simulator is not loaded yet.
const GATE = `
  import { FIRST } from "./src/learn/lessons/first-contribution.ts";
  import { createStore } from "./src/learn/store.ts";
  let open; const gate = new Promise((ok) => { open = ok; });
  const more = async () => { await gate; await import("@gh-watch/git-sim/later"); return import("@gh-watch/git-sim/help"); };
  const offline = () => Promise.reject(new Error("offline"));`;
const fresh = (code, ...args) => JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", GATE + code, ...args], { cwd: new URL("..", import.meta.url), encoding: "utf8" }));

// This one comes first: once the second part is here, it stays for the whole file.
test("a failed download changes nothing and says so, and the next try works", async () => {
  let tries = 0;
  const s = await createStore(FIRST, null, () => (tries++ ? more() : Promise.reject(new Error("offline"))));
  const before = JSON.stringify(now(s.play).v);
  const r = await s.run("git log");
  assert.equal(r.code, 1);
  assert.deepEqual(lines(s), ["git log", "The rest of the simulator did not load. Check your internet connection. Then try again, or reload the page. Your progress is saved."]);
  assert.equal(JSON.stringify(now(s.play).v), before);
  assert.deepEqual(s.play.ran, []);
  assert.equal((await s.run("git log")).code, 128);
  assert.equal(tries, 2);
});

test("a command runs at once, and one from the second part waits its turn", () => {
  const out = fresh(`
    const s = await createStore(FIRST, null, more), out = [];
    const names = () => s.rows.filter((r) => r.kind === "cmd").map((r) => r.spans[0].text);
    s.run("gh repo fork lumen-dev/lumen --clone && cd lumen");
    out.push(s.play.won !== null); // true in the same tick
    const late = s.run("git log --oneline"), after = s.run("git switch -c mine");
    await new Promise((ok) => setTimeout(ok, 20));
    out.push(names());
    open();
    out.push((await late).code, (await after).code, names());
    console.log(JSON.stringify(out));`);
  const first = "gh repo fork lumen-dev/lumen --clone && cd lumen";
  assert.deepEqual(out, [true, [first, "git log --oneline"], 0, 0, [first, "git log --oneline", "git switch -c mine"]]);
});

test("both lessons begin with the first download only", () => {
  const out = fresh(`
    const { CONFLICTS } = await import("./src/learn/lessons/conflicts.ts"), out = [];
    for (const lesson of [FIRST, CONFLICTS]) out.push((await createStore(lesson, null, offline)).play.step);
    console.log(JSON.stringify(out));`);
  assert.deepEqual(out, [0, 0]);
});

test("a command that waits is dropped when the step is restarted", () => {
  const out = fresh(`
    const s = await createStore(FIRST, null, more), late = s.run("gh repo fork lumen-dev/lumen; gh pr list");
    s.restart(); open(); await late;
    console.log(JSON.stringify([s.play.ran.length, s.play.won]));`);
  assert.deepEqual(out, [0, null]);
});

test("a reload comes back to the same step, world and lines, and goes on", async () => {
  const st = memory(), a = await createStore(FIRST, st, more);
  await upTo(a, "review");
  await a.run("git status");
  const b = await createStore(FIRST, st, more);
  assert.equal(stepOf(b.play).id, "review");
  assert.deepEqual(now(b.play).v, now(a.play).v);
  assert.deepEqual(b.rows, a.rows);
  assert.deepEqual(b.history, a.history);
  b.restart();
  await showMe(b);
  assert.notEqual(b.play.won, null);
  await upTo(b, "cleanup");
  assert.equal(offPath(b.play), null);
});

test("a won step is still won after a reload", async () => {
  const st = memory(), a = await createStore(FIRST, st, more);
  await showMe(a);
  const b = await createStore(FIRST, st, more);
  assert.notEqual(b.play.won, null);
  assert.equal(b.play.step, 0);
  await b.next();
  assert.equal(b.play.step, 1);
});

for (const [what, change] of [["lesson", (l) => { l.version = 0; }], ["engine", (l) => { l.engine = 1; }]]) {
  test(`a new ${what} version plays the lesson again up to the same step and says so`, async () => {
    const st = memory(), a = await createStore(FIRST, st, more);
    await upTo(a, "rebase");
    put(st, change);
    const b = await createStore(FIRST, st, more);
    assert.equal(stepOf(b.play).id, "rebase");
    assert.equal(offPath(b.play), null);
    assert.match(lines(b, "note").at(-1), RERUN);
    assert.doesNotMatch(lines(await createStore(FIRST, st, more), "note").slice(0, -1).join(), RERUN);
  });
}

test("old progress that cannot be played again offline is kept, not lost", async () => {
  const st = memory(), a = await createStore(FIRST, st, more);
  await upTo(a, "rebase");
  put(st, (l) => { l.version = 0; });
  const old = st.getItem(KEY);
  const out = fresh(`
    let data = process.argv[1];
    const st = { getItem: () => data, setItem: (k, v) => { data = v; } }, s = await createStore(FIRST, st, offline);
    await s.run("gh repo fork lumen-dev/lumen");
    console.log(JSON.stringify([s.play.step, s.play.won !== null, s.rows[0].spans[0].text, data]));`, old);
  assert.deepEqual([out[0], out[1], out[3]], [0, true, old]);
  assert.match(out[2], /step 15/);
});

test("Start over gives up old progress for good, also when it was only kept for later", async () => {
  const st = memory(), a = await createStore(FIRST, st, more);
  await upTo(a, "rebase");
  put(st, (l) => { l.version = 0; });
  const saved = fresh(`
    let data = process.argv[1];
    const st = { getItem: () => data, setItem: (k, v) => { data = v; } }, s = await createStore(FIRST, st, offline);
    s.startOver();
    await s.run("gh repo fork lumen-dev/lumen");
    console.log(data);`, st.getItem(KEY));
  assert.deepEqual([saved.lessons[FIRST.id].step, saved.lessons[FIRST.id].version, saved.lessons[FIRST.id].won !== null], [0, FIRST.version, true]);
});

const JUNK = ["{", "null", "[]", '"x"', "{}", '{"v":2}', '{"v":1}', '{"v":1,"lessons":null}', `{"v":1,"lessons":{"${FIRST.id}":7}}`, `{"v":1,"lessons":{"${FIRST.id}":{"version":1,"engine":2,"step":3}}}`];
for (const junk of JUNK) {
  test(`junk in storage starts fresh: ${junk}`, async () => {
    const st = memory({ [KEY]: junk }), s = await createStore(FIRST, st, more);
    assert.deepEqual([s.play.step, s.rows.length], [0, 0]);
    await showMe(s);
    assert.equal((await createStore(FIRST, st, more)).play.won !== null, true);
  });
}

test("a saved lesson with one broken part starts fresh", async () => {
  const st = memory(), a = await createStore(FIRST, st, more);
  await upTo(a, "commit");
  const good = st.getItem(KEY);
  for (const [name, bad] of Object.entries({ step: 99, world: "{", start: 5, won: 5, ran: "x", rows: [{ kind: "out" }], history: [1], objects: {} })) {
    st.setItem(KEY, good);
    put(st, (l) => { l[name] = bad; });
    const b = await createStore(FIRST, st, more);
    assert.equal(b.play.step, 0, name);
  }
});

test("a storage that throws still plays", async () => {
  const no = () => { throw new Error("blocked"); };
  for (const st of [null, { getItem: no, setItem: no }, { getItem: () => null, setItem: no }]) {
    const s = await createStore(FIRST, st, more);
    await showMe(s);
    await s.next();
    assert.equal(s.play.step, 1);
  }
});

test("only 200 lines are kept", async () => {
  const st = memory(), s = await createStore(FIRST, st, more);
  for (let i = 0; i < 130; i++) await s.run(`echo line ${i}`);
  assert.equal(s.rows.length, 200);
  assert.equal(lines(s).at(-1), "line 129");
  assert.equal(saved(st).lessons[FIRST.id].rows.length, 200);
});

test("undo goes back one change, and not past the step's start", async () => {
  const s = await createStore(FIRST, null, more);
  await upTo(s, "branch");
  assert.equal(s.canUndo(), false);
  assert.equal(s.undo(), false);
  const start = now(s.play).v;
  await s.run("touch a.txt");
  const one = now(s.play).v;
  await s.run("git status"); // changes nothing, so undo skips it
  await s.run("git add a.txt");
  assert.equal(s.undo(), true);
  assert.deepEqual(now(s.play).v, one);
  assert.equal(s.undo(), true);
  assert.deepEqual(now(s.play).v, start);
  assert.deepEqual(s.play.ran, []);
  assert.equal(s.canUndo(), false);
  assert.match(lines(s, "note").at(-1), /^Undo: took back/);
});

test("undo of the winning command takes the win back", async () => {
  const s = await createStore(FIRST, null, more);
  await upTo(s, "look");
  await s.run("git status"); // wins without changing the project
  assert.notEqual(s.play.won, null);
  s.undo();
  assert.equal(s.play.won, null);
  await showMe(s);
  await s.next();
  assert.equal(s.canUndo(), false);
});

test("two lines sent at once run in order", async () => {
  const s = await createStore(FIRST, null, more);
  await Promise.all(["gh repo fork lumen-dev/lumen", "git clone https://github.com/you/lumen.git", "cd lumen", "git log --oneline"].map((l) => s.run(l)));
  assert.equal(now(s.play).v.cwd, "/home/you/lumen");
  assert.deepEqual(s.play.ran.map((r) => r.code), [0, 0, 0, 0]);
});

test("an error is followed by its hint line", async () => {
  const s = await createStore(FIRST, null, more);
  await s.run("git status");
  await new Promise(setImmediate); // the hint is a moment behind the error
  assert.deepEqual(s.rows.map((r) => r.kind), ["cmd", "err", "hint"]);
  await s.run("git status"); // the hints are here now, so this one is whole in the same tick
  s.run("git status");
  await 0;
  assert.equal(s.rows.length, 9);
});

test("a hint after a success stays away while the card says that this was the wrong way", async () => {
  const s = await createStore(CONFLICTS, null, more), kinds = () => s.rows.slice(s.rows.findLastIndex((r) => r.kind === "cmd") + 1).map((r) => r.kind);
  await s.load(); // the hints
  await upTo(s, "choose");
  await s.run("git checkout --ours README.md");
  assert.match(offPath(s.play), /Jonas's whole file/);
  assert.ok(!kinds().includes("hint"), "the hint would say git add");
  await s.run("git checkout --theirs README.md");
  assert.equal(kinds().at(-1), "hint");
});

test("words in backticks are a command to press in the page's own words, and only there", async () => {
  const s = await createStore(FIRST, null, more), tones = () => s.rows.at(-1).spans.map((x) => [x.text, x.tone]);
  await s.run("gh repo fork lumen-dev/lumen --clone && cd lumen && touch a && git add a && git commit -m 'Use `npm`'");
  s.undo();
  assert.equal(s.rows.at(-1).spans.length, 1);
  assert.match(text(s.rows.at(-1)), /Use `npm`/);
  s.say("Type `git push` now.");
  assert.deepEqual(tones(), [["Type ", undefined], ["git push", "cmd"], [" now.", undefined]]);
});

test("the prompt shows the folder and the branch", async () => {
  const s = await createStore(FIRST, null, more);
  await upTo(s, "cd");
  await s.run("cd lumen");
  await s.run("git switch --detach HEAD~1");
  await s.run("pwd");
  const id = now(s.play).v.repos.find((r) => r.place === "laptop").head.id.slice(0, 7);
  assert.deepEqual(s.rows.filter((r) => r.kind === "cmd").slice(-3).map((r) => r.prompt), ["~", "~/lumen (main)", `~/lumen (${id})`]);
});

test("clear empties the lines, and history keeps each line once in a row", async () => {
  const s = await createStore(FIRST, null, more);
  await s.run("ls");
  await s.run("ls");
  await s.run("  ");
  await s.run("clear");
  assert.deepEqual(s.rows, []);
  assert.deepEqual(s.history, ["ls", "clear"]);
});

test("an edit prints a note, and tells listeners what changed", async () => {
  const s = await createStore(FIRST, null, more), seen = [];
  await upTo(s, "typo");
  s.on((c) => seen.push(c));
  await showMe(s);
  assert.equal(lines(s).at(-1), "You edited README.md: 1 line changed");
  assert.equal(seen.length, 1);
  assert.equal(seen[0].how, "run");
  assert.notDeepEqual(seen[0].before, seen[0].after);
  s.undo();
  assert.deepEqual([seen[1].how, seen[1].result], ["back", null]);
  assert.deepEqual(seen[1].after, seen[0].before);
});

test("restart, chapters and start over", async () => {
  const st = memory({ other: "1" }), s = await createStore(FIRST, st, more);
  await s.goChapter(4);
  assert.equal(stepOf(s.play).id, "fetch");
  assert.equal(offPath(s.play), null);
  await s.run("cd ~");
  s.restart();
  assert.equal(offPath(s.play), null);
  assert.equal(s.canUndo(), false);
  const all = saved(st);
  all.lessons.second = { step: 1 };
  st.setItem(KEY, JSON.stringify(all));
  s.startOver();
  assert.deepEqual([s.play.step, s.rows, s.history], [0, [], []]);
  assert.deepEqual(saved(st).lessons.second, { step: 1 });
  assert.equal((await createStore(FIRST, st, more)).play.step, 0);
});

test("Undo takes back a jump to another chapter, with your own work", async () => {
  const s = await createStore(FIRST, null, more), here = () => JSON.stringify([s.play.step, now(s.play).v, s.play.ran, s.play.won]);
  await upTo(s, "branch");
  await s.run("git switch -c my-fix");
  await s.next();
  await s.run("sed -i 's/Lumne/Lumen/' README.md");
  const mine = here();
  await s.goChapter(1);
  assert.match(lines(s, "note").at(-1), /Undo/);
  await s.goChapter(4); // only looking around, so the way back stays the same
  assert.equal(s.canUndo(), true);
  s.undo();
  assert.equal(here(), mine);
  assert.match(lines(s, "note").at(-1), /step 6/);
  await s.goChapter(4);
  await s.run("cd ~");
  s.undo(); // first your last command, then the jump
  assert.equal(stepOf(s.play).id, "fetch");
  s.undo();
  assert.equal(here(), mine);
  await s.goChapter(4);
  await showMe(s);
  await s.next();
  assert.equal(s.canUndo(), false);
});

test("next says so when it had to put the project back", async () => {
  const s = await createStore(FIRST, null, more);
  await upTo(s, "commit");
  await showMe(s);
  await s.run("git switch main");
  await s.next();
  assert.equal(stepOf(s.play).id, "push");
  assert.match(lines(s, "note").at(-1), /put back/);
});

test("the grey text is the step's command first, then the newest line that fits", () => {
  const h = ["git switch -c a", "git status", "git switch main"];
  assert.equal(suggest("", "git add README.md", h), "");
  assert.equal(suggest("git", "git add README.md", h), "git add README.md");
  assert.equal(suggest("git s", "git add README.md", h), "git switch main");
  assert.equal(suggest("git switch main", undefined, h), "");
  assert.equal(suggest("cd", undefined, h), "");
});

test("Tab finishes a word, or goes as far as the names agree", () => {
  assert.deepEqual(tab("git sw", { start: 4, options: ["switch"] }), { text: "git switch ", list: [] });
  assert.deepEqual(tab("cat do", { start: 4, options: ["docs/"] }), { text: "cat docs/", list: [] });
  assert.deepEqual(tab("git re", { start: 4, options: ["remote", "remove"] }), { text: "git remo", list: [] });
  assert.deepEqual(tab("git remo", { start: 4, options: ["remote", "remove"] }), { text: "git remo", list: ["remote", "remove"] });
  assert.deepEqual(tab("git zz", { start: 4, options: [] }), { text: "git zz", list: [] });
});

test("load() gets the second download once, and help is there for Tab without any error first", async () => {
  let asked = 0;
  const store = await createStore(FIRST, null, () => { asked++; return more(); });
  assert.equal(store.help(), null);
  await Promise.all([store.load(), store.load()]);
  assert.equal(typeof store.help()?.complete, "function");
  await store.run("git status"); // fails here: no project yet
  assert.equal(asked, 1);
});

test("load() that fails can be tried again", async () => {
  let asked = 0;
  const store = await createStore(FIRST, null, () => (asked++ ? more() : Promise.reject(new Error("offline"))));
  await assert.rejects(store.load());
  assert.equal(store.help(), null);
  await store.load();
  assert.notEqual(store.help(), null);
});

test("messages of a command that worked are not marked as errors", async () => {
  const s = await createStore(FIRST, null, more);
  await upTo(s, "push");
  s.rows.length = 0;
  assert.equal((await s.run("git push -u origin fix-typo")).code, 0);
  assert.ok(lines(s).some((l) => l.includes("[new branch]")), "git's own message is there");
  assert.deepEqual(lines(s, "err"), []);
  await s.run("git push nowhere");
  assert.ok(lines(s, "err")[0].startsWith("fatal:"));
});

test("a change says how it came: a command, a step back, a jump, or only a note", async () => {
  const s = await createStore(FIRST, null, more), seen = [];
  s.on((c) => seen.push([c.how, c.result?.events.map((e) => e.type) ?? null]));
  await s.run("gh repo fork lumen-dev/lumen");
  assert.equal(seen.at(-1)[0], "run");
  assert.ok(seen.at(-1)[1].includes("transfer"));
  s.undo();
  assert.deepEqual(seen.at(-1), ["back", null]);
  s.say("hello");
  assert.deepEqual(seen.at(-1), ["note", null]);
  s.restart();
  assert.deepEqual(seen.at(-1), ["jump", null]);
  await s.goChapter(3);
  assert.deepEqual(seen.at(-1), ["jump", null]);
});

test("going on tells what other people did before the step", async () => {
  const s = await createStore(FIRST, null, more), seen = [];
  await upTo(s, "push-again");
  s.on((c) => seen.push([c.how, c.result?.events.map((e) => e.type) ?? null]));
  await showMe(s);
  await s.next();
  assert.equal(stepOf(s.play).id, "fetch");
  assert.equal(seen.at(-1)[0], "run");
  assert.equal(seen.at(-1)[1].filter((t) => t === "commit").length, 2, "two teammates pushed");
});

test("while the hint of an error is still loading, the next command runs", () => {
  const out = fresh(`
    const s = await createStore(FIRST, null, more), kinds = () => s.rows.map((r) => r.kind);
    s.run("git status");
    const next = s.run("gh repo fork lumen-dev/lumen");
    await new Promise((ok) => setTimeout(ok, 20));
    const during = [s.play.won !== null, kinds()];
    open(); await next; await new Promise((ok) => setTimeout(ok, 300));
    console.log(JSON.stringify([...during, kinds()]));`);
  assert.equal(out[0], true);
  assert.deepEqual(out[2], out[1], "the hint came too late to help, so it stays away");
});

test("the hint of the last error still comes when it has loaded", () => {
  const out = fresh(`
    const s = await createStore(FIRST, null, more);
    await s.run("git status"); open();
    await new Promise((ok) => setTimeout(ok, 300));
    console.log(JSON.stringify(s.rows.map((r) => r.kind)));`);
  assert.deepEqual(out, ["cmd", "err", "hint"]);
});

test("when the browser cannot save, the page says so once", async () => {
  const full = { getItem: () => null, setItem() { throw new Error("quota"); } }, s = await createStore(FIRST, full, more);
  await s.run("gh repo fork lumen-dev/lumen");
  await s.next();
  await showMe(s);
  assert.equal(lines(s, "note").filter((l) => /could not save/.test(l)).length, 1);
});

test("when your own branch is gone, the coach does not send you back to it", async () => {
  const s = await createStore(FIRST, null, more);
  await upTo(s, "stage");
  await s.run("git stash");
  await s.run("git switch main");
  assert.match(offPath(s.play), /git switch \{branch\}/);
  await s.run("git branch -D fix-typo");
  assert.match(offPath(s.play), /is gone/);
  assert.doesNotMatch(offPath(s.play), /git switch/);
});

test("two spaces in a command still win the step", async () => {
  const s = await createStore(FIRST, null, more);
  await upTo(s, "look");
  await s.run("git  status");
  assert.notEqual(s.play.won, null);
});

test("after a reset the coach says what is missing, not that a commit was changed", async () => {
  const s = await createStore(FIRST, null, more);
  await upTo(s, "review");
  await s.run("git reset --hard HEAD~1");
  assert.match(offPath(s.play), /no longer has the commits that are on your fork/);
});
