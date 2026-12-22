// The other people of the playground: Jonas pushes, Mira looks after your pull request.
import { test } from "node:test";
import assert from "node:assert/strict";
import "@gh-watch/git-sim/later";
import { act, createWorld, exec, snapshot } from "@gh-watch/git-sim/start";
import { WALK_SEED, nextInput, rng } from "../../../packages/git-sim/tests/helpers/walk.mjs";
import { LUMEN, LUMEN_CLONED } from "../src/learn/lessons/lumen.ts";
import { deed, ready } from "../src/learn/people.ts";
import { now } from "../src/learn/runner.ts";

const DEEDS = ["push", "same-line", "comment", "ask", "merge", "squash", "rebase", "close"], MIRA = DEEDS.slice(2);
const ask = (w, what) => deed(now({ world: w, ran: [] }), what);
const text = (r) => r.lines.map((l) => l.spans.map((s) => s.text).join("")).join("\n");
const run = (w, i) => { const r = typeof i === "string" ? exec(w, i) : act(w, i); assert.equal(r.code, 0, `${JSON.stringify(i)}: ${text(r)}`); return r; };
// Presses a button. It must work.
const press = (w, what) => { const d = ask(w, what); assert.ok(d.action, `${what}: ${d.why}`); run(w, d.action); return d; };
const world = (...inputs) => { const w = createWorld(LUMEN_CLONED); for (const i of inputs) run(w, i); return w; };
const main = (w) => w.repos["lumen-dev/lumen"].refs["refs/heads/main"];
const readme = (w) => w.repos.laptop.work.files["README.md"];
const edit = (path, text) => ({ type: "edit", path, text });
const FAST = "It starts in one second.";
const mine = (w) => [edit("README.md", readme(w).replace(FAST, "It starts at once.")), 'git commit -am "Say it shorter"'];
const changed = (...before) => { const w = world(...before); for (const i of mine(w)) run(w, i); return w; };
const withPr = () => { const w = changed("git switch -c quick"); run(w, "git push -u origin quick"); run(w, "gh pr create --fill"); return w; };

test("in any world a button either works or says what to do first", () => {
  const seen = Object.fromEntries(DEEDS.map((d) => [d, [0, 0]]));
  let offered = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const r = rng(seed), w = createWorld(WALK_SEED);
    for (let k = 0; k < 60; k++) {
      const i = k % 9 === 8 ? `git push -u origin ${w.repos.laptop.head.slice(11) || "main"}` : k % 9 === 4 ? "gh pr create --fill" : nextInput(r, w, k);
      if (typeof i === "string") exec(w, i); else act(w, i);
      if (k % 4) continue;
      const before = snapshot(w), works = [];
      for (const what of DEEDS) {
        const d = ask(w, what), at = `seed ${seed}, input ${k}, ${what}`;
        assert.equal(snapshot(w), before, `${at}: asking changed the world`);
        if (what === "rebase") assert.ok(ready(now({ world: w, ran: [] }), what) || !d.action, `${at}: looks closed, but works`);
        else assert.equal(ready(now({ world: w, ran: [] }), what), !!d.action, `${at}: looks one way and works another way`);
        seen[what][d.action ? 0 : 1]++;
        if (!d.action) { assert.match(d.why, /^[A-Z#].*[.?]$/, at); continue; }
        assert.match(d.name, /^(Jonas|Mira)'s /, at);
        assert.match(d.say, /^(Jonas|Mira) .*[.?!`]$/, at);
        const res = act(JSON.parse(JSON.stringify(w)), d.action);
        assert.equal(res.code, 0, `${at}: ${text(res)}`);
        for (const [, line] of d.say.matchAll(/`([^`]+)`/g)) { // a command that the page offers must work
          const tried = JSON.parse(JSON.stringify(w));
          act(tried, d.action);
          assert.equal(exec(tried, line).code, 0, `${at}: ${line}`);
          offered++;
        }
        works.push(d.action);
      }
      act(w, r.pick(works)); // and life goes on after one of them
    }
  }
  assert.ok(offered > 100, `only ${offered} commands offered`);
  for (const [what, [works]] of Object.entries(seen)) assert.ok(works > 10, `${what} worked only ${works} times`);
});

test("20 pushes in a row make 20 commits, and none of them is in your way", () => {
  const w = world(), before = Object.keys(w.repos["lumen-dev/lumen"].commits).length;
  for (let i = 0; i < 20; i++) press(w, "push");
  assert.equal(Object.keys(w.repos["lumen-dev/lumen"].commits).length, before + 20);
  for (const i of mine(w)) run(w, i);
  run(w, "git pull --rebase upstream main");
});

// Changes of your own, and Jonas has to find the place where the two of you collide.
const PLACES = {
  "a changed line": (w) => mine(w),
  "a new line at the end": (w) => [edit("README.md", readme(w) + "Ask us anything.\n"), 'git commit -am "Add a line"'],
  "a new line at the top": (w) => [edit("README.md", "Hello!\n" + readme(w)), 'git commit -am "Say hello"'],
  "a line taken out": (w) => [edit("README.md", readme(w).replace(FAST + "\n", "")), 'git commit -am "Take a line out"'],
  "a new file": () => [edit("notes.md", "One\nTwo\n"), "git add .", 'git commit -m "Add notes"'],
  "a deleted file": () => ["rm README.md", "git add .", 'git commit -m "Remove the readme"'],
  "code": (w) => [edit("src/server.js", w.repos.laptop.work.files["src/server.js"].replace("8080", "3000")), 'git commit -am "Change the port"'],
};
for (const [name, change] of Object.entries(PLACES)) {
  test(`Jonas on the same line stops your next merge at a conflict: ${name}`, () => {
    const w = world("git switch -c mine");
    for (const i of change(w)) run(w, i);
    for (let again = 1; again <= 3; again++) { // also when he was there before
      const was = main(w), d = press(w, "same-line"), tried = JSON.parse(JSON.stringify(w));
      assert.match(d.name, /^Jonas's change of /);
      assert.notEqual(main(w), was);
      run(tried, "git fetch upstream");
      const r = exec(tried, "git merge upstream/main");
      assert.ok(r.events.some((e) => e.type === "conflict"), `press ${again}: ${text(r)}`);
    }
  });
}

test("Jonas needs a commit of yours first", () => {
  const FIRST = "Change a line and commit it first. Then Jonas can change the same line.";
  assert.equal(ask(world(), "same-line").why, FIRST);
  assert.equal(ask(world(edit("README.md", "mine\n")), "same-line").why, FIRST); // not in a commit yet
  assert.equal(ask(createWorld(LUMEN), "same-line").why, FIRST); // nothing on the laptop
});

test("Mira answers on your open pull request", () => {
  const w = withPr(), pr = () => w.github.prs.at(-1);
  assert.equal(press(w, "comment").name, "Mira's comment");
  assert.equal(press(w, "ask").name, "Mira's request for a change");
  assert.deepEqual(pr().reviews.map((r) => [r.by, r.state]), [["mira", "comment"], ["mira", "changes"]]);
  press(w, "comment");
  assert.notEqual(pr().reviews[0].text, pr().reviews[2].text, "the same words twice");
  press(w, "close");
  assert.equal(pr().state, "closed");
  for (const d of MIRA) assert.equal(ask(w, d).why, "Your pull request is closed. Open a new one first.", d);
});

test("all three ways to merge work, and a merged pull request takes nothing more", () => {
  for (const how of ["merge", "squash", "rebase"]) {
    const w = withPr();
    press(w, how);
    assert.equal(w.github.prs[0].merged.how, how);
    for (const d of MIRA) assert.equal(ask(w, d).why, "Your pull request is merged. Open a new one first.", `${how}, then ${d}`);
  }
});

test("the terminal says what they did, and what you can do now", () => {
  const w = world(), said = (what) => press(w, what).say;
  assert.equal(said("push"), "Jonas pushed a commit to the original project. `git fetch upstream` gets it.");
  assert.equal(press(createWorld(LUMEN), "push").say, "Jonas pushed a commit to the original project.");
  for (const i of ["git switch -c quick", ...mine(w), "git push -u origin quick", "gh pr create --fill"]) run(w, i);
  assert.equal(said("comment"), "Mira wrote: Nice work! I will read it today.");
  assert.equal(said("ask"), "Mira asks for a change: Can you add a line to the docs about this?");
  assert.equal(said("squash"), "Mira merged your pull request. All its commits are one new commit on main now.");
  const v = withPr();
  assert.equal(press(v, "same-line").say, "Jonas changed README.md at the same place as you. `git fetch upstream` gets it. Merge it then, and you get a conflict to solve.");
  assert.equal(press(v, "close").say, "Mira closed your pull request.");
  assert.equal(press(withPr(), "merge").say, "Mira merged your pull request. Your commits are on main now, with one extra commit that joins them.");
  assert.equal(press(withPr(), "rebase").say, "Mira merged your pull request. Your commits are on main now, as new copies.");
});

test("Mira says what to do when there is no pull request, or one with a conflict", () => {
  for (const d of MIRA) assert.equal(ask(world(), d).why, "Open a pull request first.", d);
  const w = withPr();
  press(w, "same-line");
  for (const d of ["merge", "squash", "rebase"]) assert.equal(ask(w, d).why, "Your pull request has a conflict. Bring main into your branch, solve it, and push. Then Mira can merge it.", d);
  press(w, "comment"); // the rest still works
  press(w, "close");
});

test("a pull request that merges but does not rebase: the button looks open, and a press says which way works", () => {
  const w = world("git switch -c there-and-back"), text = readme(w);
  for (const i of [edit("README.md", text.replace(FAST, "It starts at once.")), 'git commit -am "Try a word"', edit("README.md", text.replace("License: MIT.", "License: MIT, for all.")), 'git commit -am "Take it back"', "git push -u origin there-and-back", "gh pr create --fill"]) run(w, i);
  run(w, { type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "Mine", files: { "README.md": text.replace(FAST, "It starts fast.") } });
  const n = now({ world: w, ran: [] });
  for (const d of ["merge", "squash", "rebase"]) assert.ok(ready(n, d), d);
  assert.equal(ask(w, "rebase").why, "One of your commits does not fit on main by itself. Merge or Squash works here.");
  press(w, "squash");
});

test("the page offers the fetch that brings Jonas's commit, and stays silent when none does", () => {
  const PUSHED = "Jonas pushed a commit to the original project.", of = (...inputs) => { const w = createWorld(LUMEN); for (const i of inputs) run(w, i); return ask(w, "push").say; };
  assert.equal(of(), PUSHED);
  assert.equal(of("gh repo fork lumen-dev/lumen --clone"), PUSHED); // still outside the folder
  assert.equal(of("gh repo fork lumen-dev/lumen --clone", "cd lumen"), `${PUSHED} \`git fetch upstream\` gets it.`);
  assert.equal(of("git clone https://github.com/lumen-dev/lumen.git", "cd lumen"), `${PUSHED} \`git fetch origin\` gets it.`);
  assert.equal(of("gh repo fork lumen-dev/lumen", "git clone https://github.com/you/lumen.git", "cd lumen"), PUSHED);
});
