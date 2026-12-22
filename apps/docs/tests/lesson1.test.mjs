import { test } from "node:test";
import assert from "node:assert/strict";
import "@gh-watch/git-sim/later";
import { GIT, parseLine } from "@gh-watch/git-sim/start";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { named, next, now, offPath, ownInputs, play, put, restart, stepOf } from "../src/learn/runner.ts";

const showMe = (p) => { for (const i of ownInputs(p)) put(p, i); };
const afterText = (p) => { const s = stepOf(p); return named(typeof s.after === "string" ? s.after : s.after(now(p)), now(p).branch); };
const nth = (id) => FIRST.steps.findIndex((s) => s.id === id);

test("the lesson has 21 steps in six chapters, in order", () => {
  assert.equal(FIRST.steps.length, 21);
  assert.equal(FIRST.chapters.length, 6);
  assert.deepEqual([...new Set(FIRST.steps.map((s) => s.chapter))], [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(FIRST.steps.map((s) => s.chapter), FIRST.steps.map((s) => s.chapter).sort((a, b) => a - b));
  assert.equal(new Set(FIRST.steps.map((s) => s.id)).size, 21);
});

test("each goal is false before its command and true after", () => {
  const p = play(FIRST);
  FIRST.steps.forEach((s, i) => {
    assert.equal(p.step, i);
    assert.equal(offPath(p), null, `${s.id} begins off the path`);
    assert.equal(p.won, null, `${s.id} begins won`);
    const inputs = ownInputs(p);
    inputs.forEach((input, k) => {
      const r = put(p, input), last = k === inputs.length - 1;
      assert.equal(r.code !== 0, last && !!s.refused, `${s.id}: ${r.lines.map((l) => l.spans.map((x) => x.text).join("")).join("\n")}`);
      assert.equal(p.won !== null, last, `${s.id} after input ${k + 1}`);
    });
    assert.equal(next(p), "ok", s.id);
  });
});

test("play begins every step the same way as walking there", () => {
  const p = play(FIRST);
  for (let i = 0; i < 21; i++) {
    assert.deepEqual(now(play(FIRST, i)).v, now(p).v, FIRST.steps[i].id);
    showMe(p);
    next(p);
  }
});

// A sentence can depend on the state, so it is read with your branch there and without it.
const says = ({ say }) => (typeof say === "string" ? [say] : [play(FIRST, 5), play(FIRST, 0)].map((p) => say(now(p))));
const texts = (s) => [s.title, s.text, s.drag?.say ?? "", ...s.needs.flatMap(says), ...(typeof s.after === "string" ? [s.after] : [String(s.after)])];

test("every sentence the coach can say is whole, and short", () => {
  for (const s of FIRST.steps) {
    for (const t of [s.text, ...s.needs.flatMap(says), ...(typeof s.after === "string" ? [s.after] : [])]) {
      const plain = t.replace(/<code>.*?<\/code>/g, "code").replace(/<[^>]+>/g, "");
      assert.match(plain, /[.?!:]$/, `${s.id}: ${t}`);
      for (const sentence of plain.split(/(?<=[.?!:])\s+/)) assert.ok(sentence.split(" ").length <= 22, `${s.id}: ${sentence}`);
    }
  }
});

test("the text only names commands the simulator knows", () => {
  const known = (line) => { const q = parseLine(named(line, "fix-typo")); assert.ok(!("err" in q), line);
    for (const { words } of q.parts) assert.ok(words[0] === "gh" ? ["repo", "pr"].includes(words[1]) : words[0] === "git" ? words[1] === "clone" || words[1] in GIT : words[0] === "cd", line); };
  for (const s of FIRST.steps) {
    if (s.command) known(s.command);
    for (const t of texts(s)) for (const [, c] of t.matchAll(/<code>((?:git|gh|cd) [^<]+)<\/code>/g)) known(c);
  }
});

test("the words under a command are the command", () => {
  for (const s of FIRST.steps) {
    if (!s.command) { assert.equal(s.parts, undefined, s.id); continue; }
    assert.equal(s.parts.map(([w]) => w).join(" "), s.command, s.id);
    for (const [w, means] of s.parts) assert.ok(means.length > 5 && means.length < 90, `${s.id}: ${w}`);
  }
});

test("a learner's branch name works to the end", () => {
  const p = play(FIRST);
  for (const s of FIRST.steps) {
    const inputs = s.id === "branch" ? ["git switch -c my-fix"] : ownInputs(p);
    for (const i of inputs) put(p, i);
    assert.notEqual(p.won, null, s.id);
    if (p.step >= nth("branch")) for (const t of [...inputs, named(s.text, now(p).branch), afterText(p)]) assert.doesNotMatch(JSON.stringify(t), /fix-typo|\{branch\}/, s.id);
    next(p);
  }
  assert.equal(now(p).v.prs[0].head, "you:my-fix");
});

// A usual wrong turn at a step, and what the coach must talk about.
const WRONG = [
  ["fork", ["git clone https://github.com/lumen-dev/lumen.git"], /cloned the original/],
  ["clone", ["git clone https://github.com/lumen-dev/lumen.git"], /cloned the original/],
  ["upstream", ["cd ~"], /left the project folder/],
  ["upstream", ["git remote add upstream https://github.com/you/lumen.git"], /upstream/],
  ["branch", ["git switch --detach HEAD~1"], /on a commit/],
  ["typo", ["rm README.md"], /README/],
  ["commit", ["git switch main"], /switch/],
  ["push", ["git push origin {branch}"], /-u/],
  ["review", ["gh pr close 1"], /closed/],
  ["review", ["git push origin --delete {branch}"], /closed/],
  ["review", ['git commit --amend -m "One commit"'], /no longer has the commits/],
  ["fetch", ["git pull --no-rebase upstream main"], /only downloads/],
  ["rebase", ["git merge upstream/main"], /merge/],
  ["rebase", ["touch notes.txt && git add notes.txt"], /not in a commit/],
  ["fetch", ["git revert --no-edit HEAD~2", "git revert --no-edit HEAD"], /another file/],
  ["rejected", ["git push", "git pull --no-rebase"], /merge|old copies/],
  ["lease", ["git reset --hard HEAD~2"], /README|commit/],
  ["pull", ["git switch -c other"], /main/],
  ["cleanup", ["git reset --hard HEAD~2"], /main/],
  ["cleanup", ["git switch {branch}", 'git commit --allow-empty -m "One more"', "git switch main"], /not part of the project/],
  ["push", ["git push -u origin {branch}", "gh pr create --fill", "gh pr merge 1 --squash"], /merged already/, "won"],
  ["review", ["gh pr merge 1 --squash"], /merged already/],
];
for (const [id, lines, says, won] of WRONG) { // won: the step was done before the wrong turn
  test(`wrong turn at ${id}: ${lines.at(-1)}`, () => {
    const p = play(FIRST, nth(id));
    for (const l of lines) put(p, named(l, now(p).branch));
    if (id !== "rejected" && !won) assert.equal(p.won, null, "a wrong turn must not win");
    assert.match(offPath(p) ?? "", says);
    restart(p);
    showMe(p);
    assert.notEqual(p.won, null, "Restart and Show me win the step");
    assert.equal(next(p), "ok");
  });
}

test("gh repo fork --clone does the first steps in one go, and they begin as won", () => {
  const p = play(FIRST);
  put(p, "gh repo fork lumen-dev/lumen --clone");
  next(p);
  assert.deepEqual([stepOf(p).id, p.already], ["clone", true]);
  next(p);
  assert.deepEqual([stepOf(p).id, p.already], ["cd", false]);
  showMe(p);
  next(p);
  assert.deepEqual([stepOf(p).id, p.already], ["upstream", true]);
});

test("going straight to the careful push skips the rejection without a false claim", () => {
  const p = play(FIRST, nth("rejected"));
  put(p, "git push --force-with-lease");
  assert.notEqual(p.won, null);
  assert.doesNotMatch(afterText(p), /sees two different histories/);
  next(p);
  assert.deepEqual([stepOf(p).id, p.already], ["lease", true]);
});

// Lines and clicks that a lost, curious or careless learner might send at any time.
const ANY = ["git reset --hard HEAD~2", "git reset --hard HEAD~1", "rm README.md", "echo hi > README.md", "echo more >> README.md", "rm src/router.js", "echo x > docs/setup.md",
  "git switch --detach HEAD~1", "git switch main", "git switch {branch}", "git switch -c other", "git branch -D {branch}", "git branch -m {branch} renamed", "git push --force origin main",
  "git push origin {branch}:main", "git push origin --delete {branch}", "git push origin --delete main", "git remote remove origin", "git remote remove upstream", "git remote rename upstream up", "cd ~", "cd lumen",
  "gh pr close 1", "gh pr merge 1 --squash", "gh pr create --fill", "gh repo sync you/lumen", "git add .", 'git commit -am "Wip"', 'git commit --allow-empty -m "Empty"', "git commit --amend --no-edit",
  "git stash", "git stash pop", "git merge upstream/main", "git merge main", "git rebase main", "git rebase upstream/main", "git rebase --abort", "git cherry-pick HEAD~1", "git revert HEAD --no-edit", "git revert HEAD",
  "git fetch upstream", "git fetch --all", "git pull", "git pull --rebase", "git pull --no-rebase", "git pull upstream main", "git push", "git push --force", "git restore .", "git checkout HEAD~1",
  "gh repo fork lumen-dev/lumen --clone", "git clone https://github.com/lumen-dev/lumen.git", "git clone https://github.com/you/lumen.git", "git nonsense", "ls | cat", "mkdir docs", "touch notes.txt && git add notes.txt"];
const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };

const [FROM, TO] = (process.env.SEEDS ?? "1-12").split("-").map(Number); // SEEDS=1-300 for a long local run
for (let seed = FROM; seed <= TO; seed++) {
  test(`random input never gets anyone stuck, seed ${seed}`, () => {
    const roll = dice(seed), some = (list) => list[Math.floor(roll() * list.length)], p = play(FIRST), went = { ok: 0, "put-back": 0, replayed: 0 };
    const mess = () => { for (let i = 0; i < 15; i++) put(p, roll() < 0.12 ? { type: "edit", path: "README.md", text: some(["# Lumne\n", "# Lumen\nLumen is the small web server.\n", null]) } : named(some(ANY), now(p).branch)); };
    for (let i = 0; i < 21; i++) {
      assert.equal(p.step, i);
      mess();
      restart(p);
      assert.equal(offPath(p), null, `${stepOf(p).id}: off the path right after Restart`);
      if (p.won === null) showMe(p);
      assert.notEqual(p.won, null, `${stepOf(p).id}: Restart and Show me did not win`);
      if (roll() < 0.5) mess();
      if (i === 20) break; // no step after the last one
      went[next(p)]++;
      assert.equal(offPath(p), null, `${stepOf(p).id}: begins off the path`);
    }
    assert.ok(went.ok > 0 && went["put-back"] > 0, JSON.stringify(went));
  });
}
