import { test } from "node:test";
import assert from "node:assert/strict";
import "@gh-watch/git-sim/later";
import { act, createWorld, exec, view } from "@gh-watch/git-sim/start";
import { conflictHTML, keepAction } from "../src/learn/conflict.ts";
import { badge, prCard, statusLine } from "../src/learn/html.ts";
import { LUMEN, README } from "../src/learn/lessons/lumen.ts";
import { inConflict, isStaged, waits } from "../src/learn/state.ts";
import { menuFor } from "../src/learn/choices.ts";
import { visibleText } from "./dist.mjs";

const LINE = "It starts in one second.";
const write = (line) => ({ type: "edit", path: "README.md", text: README.replace(LINE, line) });
const jonas = (line) => ({ type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "Theirs", files: { "README.md": README.replace(LINE, line) } });
const see = (w) => ({ w, v: view(w), ran: [], branch: "mine" });
const laptop = (n) => n.v.repos.find((r) => r.place === "laptop");
const text = (n) => n.w.repos.laptop.work.files["README.md"];
function world(...inputs) {
  const w = createWorld({ ...LUMEN, start: "cloned" });
  for (const i of inputs) typeof i === "string" ? exec(w, i) : act(w, i);
  return see(w);
}
const START = ["git switch -c mine", write("MINE"), 'git commit -am "Mine"', jonas("THEIRS"), "git fetch upstream"];
// How each command stops, whose words are on top, and what the page says about both sides.
const STOPS = {
  merge: { n: () => world(...START, "git merge upstream/main"), top: "On your branch", bottom: "From the branch you merge", mine: "MINE", theirs: "THEIRS" },
  rebase: { n: () => world(...START, "git rebase upstream/main"), top: "Already there", bottom: "Your commit", mine: "MINE", theirs: "THEIRS" },
  "cherry-pick": { n: () => world(...START, "git cherry-pick upstream/main"), top: "On your branch", bottom: "From the commit you copy", mine: "MINE", theirs: "THEIRS" },
  revert: { n: () => world("git switch -c mine", write("OLD"), 'git commit -am "Old"', write("MINE"), 'git commit -am "Mine"', "git revert --no-edit HEAD~1"), top: "On your branch", bottom: "Before that commit", mine: "MINE", theirs: LINE },
  stash: { n: () => world(write("STASHED"), "git stash", write("NOW"), 'git commit -am "Now"', "git stash pop"), top: "In your folder now", bottom: "From your stash", mine: "NOW", theirs: "STASHED" },
};

for (const [kind, { n: make, top, bottom, mine, theirs }] of Object.entries(STOPS)) {
  test(`${kind}: the page says where both sides come from, and Keep mine keeps your words`, () => {
    const n = make(), html = conflictHTML(n, text(n)), words = visibleText(html);
    assert.ok(words.indexOf(top) >= 0 && words.indexOf(top) < words.indexOf(bottom), words);
    for (const [what, want] of [["mine", [mine]], ["theirs", [theirs]], ["both", kind === "rebase" ? [theirs, mine] : [mine, theirs]]]) {
      assert.ok(html.includes(`data-keep="0:${what}"`), what);
      assert.deepEqual(keepAction(n, "README.md", `0:${what}`), { type: "edit", path: "README.md", text: README.replace(LINE, want.join("\n")) });
    }
  });
}

test("a file in conflict is in conflict, also after a stash pop", () => {
  for (const { n: make } of Object.values(STOPS)) {
    const n = make(), r = laptop(n), f = r.files.find((x) => x.path === "README.md");
    assert.deepEqual([inConflict(f), waits(f), isStaged(f), badge(r, f)], [true, true, false, "conflict"]);
    assert.match(visibleText(statusLine(n.v)), /1 file in conflict/);
  }
  for (const code of ["UU", "AA", "DD", "AU", "UA", "DU", "UD"]) assert.equal(inConflict({ path: "a", x: code[0], y: code[1] }), true, code);
  for (const code of ["M ", " M", "MM", "A ", "D ", " D", "??", "  ", "AM"]) assert.equal(inConflict({ path: "a", x: code[0], y: code[1] }), false, code);
});

test("markers that stayed after the rebase still know whose words are whose", () => {
  const n = world(...START, "git rebase upstream/main", "git add README.md", "git rebase --continue");
  assert.equal(laptop(n).op, undefined);
  assert.match(keepAction(n, "README.md", "0:mine").text, /\nMINE\n/);
  assert.match(keepAction(n, "README.md", "0:theirs").text, /\nTHEIRS\n/);
});

test("two conflicts are solved one at a time, and an empty side says so", () => {
  const n = world(...START, "git merge upstream/main"), two = "a\n<<<<<<< HEAD\n=======\nb\n>>>>>>> x\nc\n<<<<<<< HEAD\nd\n=======\ne\n>>>>>>> x\n";
  n.w.repos.laptop.work.files["README.md"] = two;
  const html = conflictHTML(n, two);
  assert.equal([...html.matchAll(/data-keep="/g)].length, 6);
  assert.match(visibleText(html), /nothing here/);
  assert.deepEqual([...html.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1]), [1, 2].flatMap((i) => ["mine", "both", "theirs"].map((what) => `Keep ${what}, conflict ${i} of 2`)));
  assert.ok(!conflictHTML(n, "<<<<<<< HEAD\nd\n=======\ne\n>>>>>>> x\n").includes("aria-label")); // one conflict: the words are enough
  assert.equal(keepAction(n, "README.md", "1:theirs").text, "a\n<<<<<<< HEAD\n=======\nb\n>>>>>>> x\nc\ne\n");
});

test("text without a whole conflict is drawn the usual way, and strange text stays text", () => {
  const n = world(...START, "git merge upstream/main");
  assert.equal(conflictHTML(n, "plain\n"), null);
  assert.equal(conflictHTML(n, "<<<<<<< HEAD\nhalf\n"), null);
  assert.ok(!conflictHTML(n, "<<<<<<< HEAD\n<b>x</b>\n=======\ny\n>>>>>>> <i>\n").includes("<b>x"));
});

test("a file with markers cannot go to Staged by a menu", () => {
  const n = STOPS.stash.n(), all = menuFor(n, "file:README.md").map((c) => c.command);
  assert.ok(!all.includes("git add README.md") && !all.includes("git restore README.md"), all.join());
});

test("the pull request says when it has conflicts", () => {
  const open = [...START.slice(0, 3), "git push -u origin mine", "gh pr create --fill"], n = world(...open, jonas("THEIRS"));
  assert.match(visibleText(prCard(n)), /Conflicts/);
  assert.doesNotMatch(visibleText(prCard(world(...open))), /Conflicts/);
  assert.doesNotMatch(visibleText(prCard(world(...open, jonas("THEIRS"), "gh pr close 1"))), /Conflicts/);
});
