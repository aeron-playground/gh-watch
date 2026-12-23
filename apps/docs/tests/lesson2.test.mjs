import { test } from "node:test";
import assert from "node:assert/strict";
import { conflictBlocks, pickSide } from "@gh-watch/git-sim/start";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { committed, head, joined, laptop, own, stateOf, tidy, within, working } from "../src/learn/lessons/checks.ts";
import { newest } from "../src/learn/lessons/needs.ts";
import { keepAction } from "../src/learn/conflict.ts";
import { named, next, now, offPath, ownInputs, play, put, restart, stepOf } from "../src/learn/runner.ts";
import { prCard } from "../src/learn/html.ts";
import { afterText, everyLesson, neverStuck, nth as find, oldCopies, showMe, wrongTurn } from "./helpers/lesson.mjs";
import { visibleText } from "./dist.mjs";

const README = "README.md", nth = (id) => find(CONFLICTS, id);
const text = (n) => n.w.repos.laptop.work.files[README];
const write = (change) => (n) => ({ type: "edit", path: README, text: change(text(n)) });
const keep = (what) => (n) => keepAction(n, README, `0:${what}`);
everyLesson(CONFLICTS, { steps: 16, early: 5 });

// Every way to answer the two questions. The words of the second answer stand for the learner's own.
const ANSWERS = { "keep mine": keep("mine"), "keep theirs": keep("theirs"), "keep both": keep("both"),
  "free words": write((t) => { const [{ from, to }] = conflictBlocks(t), lines = t.split("\n"); lines.splice(from, to - from + 1, "Words that nobody wrote before."); return lines.join("\n"); }) };
for (const [a, first] of Object.entries(ANSWERS)) for (const [b, second] of Object.entries(ANSWERS)) {
  test(`${a}, and then ${b}, goes on to the end without a detour`, () => {
    const p = play(CONFLICTS);
    for (const s of CONFLICTS.steps) {
      if (s.id === "choose") put(p, first(now(p))); else if (s.id === "write") put(p, second(now(p))); else showMe(p);
      assert.notEqual(p.won, null, `${s.id}: ${offPath(p)}`);
      if (p.step < 15) assert.equal(next(p), "ok", s.id);
    }
    assert.doesNotMatch(visibleText(prCard(now(p))), /Conflicts/);
  });
}

test("the answers are the ones the texts promise", () => {
  const p = play(CONFLICTS, nth("choose"));
  showMe(p);
  assert.match(text(now(p)), /\nIt starts in half a second\.\n[^]*\nInstall it with npm, in one command\.\n/);
  const q = play(CONFLICTS, nth("write"));
  showMe(q);
  assert.match(text(now(q)), /\nInstall it with npm, in one short command\.\n/);
  for (const [{ world }, sides] of [[play(CONFLICTS, nth("choose")), ["on any laptop", "half a second"]], [play(CONFLICTS, nth("write")), ["npm", "short"]]]) {
    const file = world.repos.laptop.work.files[README]; // a rebase has your words at the bottom, a merge at the top
    assert.deepEqual([pickSide(file, "ours").includes(sides[0]), pickSide(file, "theirs").includes(sides[1])], [true, true]);
  }
});

test("the pull request has conflicts exactly when the texts say so", () => {
  const p = play(CONFLICTS), seen = [];
  for (const s of CONFLICTS.steps) { showMe(p); seen.push([s.id, /Conflicts/.test(visibleText(prCard(now(p))))]); next(p); }
  assert.deepEqual(seen.filter(([, torn]) => torn).map(([id]) => id), ["faster", "rebase", "where", "choose", "add", "continue", "again", "merge", "abort", "once-more", "write", "add-2", "save"]);
});

test("the short status is explained in its own letters", () => {
  for (const line of ["git status -s", "git status --short", "git status -sb"]) {
    const p = play(CONFLICTS, nth("where"));
    put(p, line);
    assert.match(afterText(p), /<code>UU<\/code> in front of a file means that both sides changed it, and git waits for your answer/, line);
    assert.doesNotMatch(afterText(p), /both modified/, line);
    assert.doesNotMatch(afterText(p), /README/, "true also when the question is answered already");
  }
  const p = play(CONFLICTS, nth("where"));
  put(p, "git status");
  assert.match(afterText(p), /both modified/);
});

test("other ways that work win too", () => {
  for (const [id, lines] of [
    ["continue", ['git commit -am "Say how to start fast"', "git rebase --continue"]],
    ["abort", ["git reset --hard"]],
    ["save", ["git merge --continue"]],
    ["save", ['git commit -m "Bring in the news"']],
    ["force", ["git push --force"]],
  ]) {
    const p = play(CONFLICTS, nth(id));
    for (const l of lines) put(p, l);
    assert.notEqual(p.won, null, `${id}: ${lines.at(-1)}: ${offPath(p)}`);
    assert.equal(next(p), "ok", id);
  }
});

test("a learner who runs ahead gets the finished steps as done", () => {
  const p = play(CONFLICTS, nth("rebase"));
  showMe(p);
  for (const l of [keep("mine")(now(p)), "git add README.md", "git rebase --continue"]) put(p, l);
  for (const id of ["where", "choose", "add", "continue"]) { assert.equal(next(p), "ok"); assert.deepEqual([stepOf(p).id, p.already], [id, true]); }
  assert.equal(next(p), "ok");
  assert.equal(p.already, false);
});

test("a command the simulator does not know changes nothing", () => {
  const p = play(CONFLICTS, nth("choose")), before = text(now(p));
  assert.notEqual(put(p, "git mergetool").code, 0);
  assert.deepEqual([text(now(p)), offPath(p)], [before, null]);
});

const onward = (p, at) => { while (p.step < CONFLICTS.steps.length - 1) { assert.equal(next(p), "ok", at); showMe(p); assert.notEqual(p.won, null, `${at}, then ${stepOf(p).id}`); } };
for (const [id, side, words] of [["choose", "theirs", "It starts in half a second."], ["write", "ours", "Install it with npm, in one command."], ["write", "theirs", "Install it with one short command."]]) {
  test(`one whole side answers the question: --${side} at ${id}, and then on to the end`, () => {
    for (const cmd of ["checkout", "restore"]) {
      const p = play(CONFLICTS, nth(id));
      assert.equal(put(p, `git ${cmd} --${side} README.md`).code, 0);
      assert.deepEqual([p.won !== null, offPath(p), text(now(p)).includes(words)], [true, null, true]);
      onward(p, `${cmd} --${side} at ${id}`);
    }
  });
}

test("--ours in the rebase takes Jonas's whole file: the card says so, and names both ways out", () => {
  for (const back of ["git checkout --theirs README.md", null]) {
    const p = play(CONFLICTS, nth("choose"));
    put(p, "git checkout --ours README.md");
    assert.equal(p.won, null);
    assert.match(offPath(p), /^This is Jonas's whole file, so your line about npm is gone too\. In a rebase, your own side is called <code>--theirs<\/code>\.$/);
    if (back) put(p, back); else { restart(p); showMe(p); }
    assert.deepEqual([p.won !== null, offPath(p)], [true, null]);
    onward(p, String(back));
  }
});

test("after git add only Restart brings the npm line back, and the card says so", () => {
  const p = play(CONFLICTS, nth("choose"));
  for (const line of ["git checkout --ours README.md", "git add README.md"]) put(p, line);
  assert.match(offPath(p), /git add<\/code> took it as your answer\. <b>Restart this step<\/b>/);
  assert.doesNotMatch(offPath(p), /--theirs/, "that does nothing any more");
  put(p, "git rebase --continue");
  assert.match(offPath(p), /nothing of your change is left/);
  restart(p);
  showMe(p);
  onward(p, "after Restart");
});

test("leaving the rebase right after it stopped is not called finished", () => {
  for (const line of ["git rebase --abort", "git rebase --quit", "git rebase --skip"]) {
    const p = play(CONFLICTS, nth("rebase"));
    showMe(p);
    assert.match(afterText(p), /This is a <b>conflict<\/b>/);
    put(p, line);
    assert.doesNotMatch(afterText(p), /finished/, line);
    assert.match(afterText(p), /You left the rebase/, line);
    assert.equal(next(p), "put-back", line);
    showMe(p);
    onward(p, line);
  }
});

test("git itself refuses to leave a conflict by switching", () => {
  for (const id of ["choose", "add", "continue", "write", "add-2"]) {
    const p = play(CONFLICTS, nth(id));
    assert.notEqual(put(p, "git switch main").code, 0, id);
    assert.equal(offPath(p), null, id);
    showMe(p);
    assert.notEqual(p.won, null, id);
  }
});

const MINE_FAST = "It starts in half a second, I timed it.";
const TORN = ["git add README.md", "git rebase --continue"], fixed = write((t) => pickSide(t, "theirs"));
for (const turn of [
  ["open", ["git switch main"], /git switch quick-start|switch/],
  ["open", ["git reset --hard HEAD~1"], /two lines/],
  ["faster", ["git pull --no-rebase upstream main"], /middle of something/],
  ["faster", ["git pull --rebase upstream main"], /middle of something/],
  ["rebase", ["git merge upstream/main"], /merge/],
  ["rebase", ["git merge upstream/main", keep("mine"), 'git commit -am "Merged"'], /merge/],
  ["rebase", ["echo more >> README.md"], /not in a commit/],
  ["where", ["git rebase --abort"], /git rebase upstream\/main/],
  ["choose", ["git rebase --abort"], /git rebase upstream\/main/],
  ["choose", ["git rebase --skip"], /--skip/],
  ["choose", TORN, /marker lines/],
  ["choose", ['git commit -am "Fixed"'], /marker lines/],
  ["choose", [write((t) => pickSide(t, "theirs").replace("with npm, ", ""))], /npm/],
  ["choose", ["rm README.md"], /npm|README/],
  ["add", [write((t) => `<<<<<<< HEAD\n${t}`)], /marker line/],
  ["continue", ["git rebase --abort"], /git rebase upstream\/main/],
  ["continue", ["git rebase --skip"], /--skip/],
  ["force", ["git reset --hard HEAD~1"], /commit/],
  ["force", ["git pull --no-rebase"], /merge/],
  ["again", ["git pull --no-rebase upstream main"], /middle of something/],
  ["merge", ["git rebase upstream/main"], /rebase/],
  ["merge", ["git rebase upstream/main", fixed, ...TORN], /rebase/],
  ["abort", [keep("mine"), 'git commit -am "Merged"'], /finished/],
  ["once-more", ["git rebase upstream/main"], /rebase/],
  ["write", ["git merge --abort"], /git merge upstream\/main/],
  ["write", ['git commit -am "Merged"'], /marker lines/],
  ["add-2", ["git merge --abort"], /git merge upstream\/main/],
  ["save", ["git merge --abort"], /git merge upstream\/main/],
  ["push", ["git reset --hard HEAD~1"], /merge commit/],
  ["push", ["gh pr close 1"], /closed/],
  ["push", ["cd ~"], /left the project folder/],
]) wrongTurn(CONFLICTS, turn);

test("every text fills in the branch's name", () => {
  const p = play(CONFLICTS);
  for (const s of CONFLICTS.steps) {
    for (const i of ownInputs(p)) put(p, i);
    for (const t of [named(s.text, now(p).branch), afterText(p)]) assert.doesNotMatch(t, /\{branch\}|undefined/, s.id);
    next(p);
  }
});

oldCopies(CONFLICTS, "continue");

const without = (...marks) => write((t) => t.split("\n").filter((l) => !marks.some((m) => l.startsWith(m))).join("\n"));
test("a file that was added with its markers and then fixed must be added again", () => {
  for (const [id, words] of [["choose", MINE_FAST], ["write", "npm installs it, in one tiny line."]]) {
    const p = play(CONFLICTS, nth(id));
    put(p, "git add README.md");
    assert.match(offPath(p) ?? "", /^$/, "the card still asks for the words");
    put(p, write((t) => { const [{ from, to }] = conflictBlocks(t), lines = t.split("\n"); lines.splice(from, to - from + 1, words); return lines.join("\n"); })(now(p)));
    assert.equal(stateOf(now(p), README), "MM");
    assert.equal(next(p), "ok");
    assert.deepEqual([p.won, p.already], [null, false], "git still has the copy with the markers");
    put(p, "git add README.md");
    assert.notEqual(p.won, null);
    for (let i = p.step; i < 15; i++) { assert.equal(next(p), "ok"); if (p.won === null) showMe(p); if (stepOf(p).chapter === 2 || id === "write") assert.ok(working(now(p), README).includes(words), stepOf(p).id); }
  }
});

test("words that change after git add are added again by Show me", () => {
  for (const id of ["continue", "save"]) {
    const p = play(CONFLICTS, nth(id) - 1);
    showMe(p);
    put(p, write((t) => `${t}One more line.\n`)(now(p)));
    assert.equal(next(p), "ok", id);
    showMe(p);
    assert.notEqual(p.won, null, id);
    assert.match(committed(now(p), README), /One more line/);
  }
});

test("a marker line that stays behind is named", () => {
  for (const id of ["choose", "write"]) for (const gone of [["<<<<<<<", "======="], ["<<<<<<<", ">>>>>>>"], ["=======", ">>>>>>>"], ["======="], [">>>>>>>"], ["<<<<<<<"]]) {
    const p = play(CONFLICTS, nth(id));
    put(p, without(...gone)(now(p)));
    assert.equal(p.won, null);
    assert.match(offPath(p) ?? "", /marker line is still in <code>README\.md<\/code>.*<b>Edit<\/b>/, `${id} without ${gone}`);
    put(p, without("<<<<<<<", "=======", ">>>>>>>")(now(p)));
    assert.notEqual(p.won, null, `${id}: ${offPath(p)}`);
  }
});

const GONE = /^Your own commit is gone/, REBASED = /^You used a rebase again/, LEFT = /^The merge is stopped, but your folder has changes .*git reset --hard/;
for (const turn of [
  ["merge", ["git switch main", "git pull upstream main"], /^You are not on your own branch now/],
  ["merge", ["git checkout upstream/main"], /^You are standing on a commit/],
  ["merge", ["git reset --hard upstream/main"], GONE],
  ["merge", ["git rebase upstream/main", "git rebase --skip"], GONE],
  ["merge", ["git rebase upstream/main"], REBASED],
  ["merge", ["rm README.md"], /^<code>README\.md<\/code> is gone/],
  ["merge", ["git reset --soft HEAD~1"], GONE],
  ["merge", ["echo more >> README.md"], /not in a commit.*merge/],
  ["once-more", ["git switch main", "git pull upstream main"], /^You are not on your own branch now/],
  ["once-more", ["git reset --hard upstream/main"], GONE],
  ["abort", ["git reset --hard HEAD~1"], GONE],
  ["abort", ["git reset"], LEFT],
  ["write", ["git reset --hard HEAD~1"], GONE],
  ["write", ["git reset"], LEFT],
  ["write", ["rm README.md"], /^<code>README\.md<\/code> is gone/],
  ["write", ["git merge --abort"], /everything is back/],
  ["add-2", ["git reset --hard HEAD~1"], GONE],
  ["add-2", ["rm README.md"], /^<code>README\.md<\/code> is gone/],
  ["save", ["git reset"], LEFT],
  ["choose", ["rm README.md"], /^<code>README\.md<\/code> is gone/],
]) wrongTurn(CONFLICTS, turn);

// What a lost, curious or careless learner might send at any time.
const ANY = ["git status", "git diff", "git log --oneline", "git add README.md", "git add .", "git rebase --continue", "git rebase --abort", "git rebase --skip", "git merge --abort", "git merge --continue",
  "git commit --no-edit", 'git commit -am "Something"', 'git commit --amend -m "Other"', "git rebase upstream/main", "git merge upstream/main", "git merge -X ours upstream/main", "git fetch upstream", "git pull", "git pull --rebase", "git pull upstream main",
  "git push", "git push --force-with-lease", "git push --force", "git checkout --ours README.md", "git checkout --theirs README.md", "git restore README.md", "git restore --staged README.md", "git reset", "git reset --hard", "git reset --hard HEAD~1", "git reset HEAD~1", "git reset --soft HEAD~1", "git reset --hard upstream/main", "git checkout upstream/main",
  "git reset --hard origin/{branch}", "git switch main", "git switch {branch}", "git switch -c other", "git switch --detach", "git branch -D {branch}", "git stash", "git stash pop", "git cherry-pick upstream/main", "git revert --no-edit HEAD",
  "gh pr close 1", "gh pr create --fill", "rm README.md", "cd ~", "cd lumen", "echo more >> README.md", "touch notes.txt", "git remote remove upstream", "git push origin --delete {branch}", "nonsense"];
const TURNS = ANY.filter((l) => /git (reset|switch|merge|rebase|commit|stash|pull|add|revert|cherry)|^rm|^echo/.test(l) || l === "git checkout upstream/main");

// What must be so when the card says a sentence.
const kind = (n) => laptop(n)?.op?.kind, onTop = (n) => within(n, newest(n), head(n)), onOwn = (n) => laptop(n)?.head.branch === n.branch && n.branch !== "main";
const TRUE = [
  [/used a rebase again/, (n) => kind(n) === "rebase" || (onOwn(n) && onTop(n) && own(n).length > 0 && !joined(n))],
  [/used a merge/, (n) => kind(n) === "merge" || joined(n)],
  [/everything is back to how it was/, (n) => !kind(n) && tidy(n) && onOwn(n) && own(n).length > 0 && !onTop(n)],
  [/own commit is gone/, (n) => own(n).length === 0],
  [/not on your own branch/, (n) => !onOwn(n)],
  [/standing on a commit/, (n) => !laptop(n).head.branch],
  [/not in a commit|changes that are not/, (n) => !tidy(n)],
  [/README\.md<\/code> is gone/, (n) => working(n, README) === undefined],
  [/marker lines? (again|is still)|has marker lines/, (n) => /^(<{7}|={7}|>{7})/m.test(working(n, README))],
  [/saved in a commit now/, (n) => /^(<{7}|={7}|>{7})/m.test(committed(n, README))],
  [/middle of something/, (n) => !!kind(n)],
  [/finished the merge already/, (n) => joined(n)],
];
for (const [i, s] of CONFLICTS.steps.entries()) test(`what the card says at ${s.id} is so, after any two commands`, () => {
  const begin = play(CONFLICTS, i), check = (p, lines) => { const say = offPath(p); if (say) for (const [words, so] of TRUE) if (words.test(say)) assert.ok(so(now(p)), `${lines.join(" && ")}: ${say}`); };
  for (const a of TURNS) for (const b of [null, ...TURNS]) {
    restart(begin);
    for (const l of [a, b]) if (l) put(begin, named(l, "quick-start"));
    check(begin, [a, b]);
  }
});

neverStuck(CONFLICTS, ANY, ["# Lumen\n", "<<<<<<< HEAD\na\n=======\nb\n>>>>>>> x\n", "=======\n", "", null]);
