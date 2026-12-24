import { test } from "node:test";
import assert from "node:assert/strict";
import "@gh-watch/git-sim/later";
import { CONFLICTS } from "../src/learn/lessons/conflicts.ts";
import { FIRST } from "../src/learn/lessons/first-contribution.ts";
import { banner, coachCard, esc, filesPanel, firstBoard, prCard, statusLine, tagHTML, tapWords, whoHTML } from "../src/learn/html.ts";
import { tagsOf } from "../src/learn/graph.ts";
import { next, now, ownInputs, play, put, stepOf } from "../src/learn/runner.ts";
import { visibleText } from "./dist.mjs";

const nth = (id) => FIRST.steps.findIndex((s) => s.id === id);
const at = (id, ...lines) => { const p = play(FIRST, nth(id)); for (const l of lines) put(p, l); return p; };
const showMe = (p) => { for (const i of ownInputs(p)) put(p, i); return p; };
const EVIL = `<b>&"'`, SAFE = "&lt;b&gt;&amp;&quot;&#39;";
const edit = (path, text) => ({ type: "edit", path, text });

test("esc makes text safe inside and outside of quotes", () => assert.equal(esc(EVIL), SAFE));

test("what a learner types is shown as text, never as HTML", () => {
  const p = at("push", "git switch -c mine", `git commit --allow-empty -m "<b>&'"`, "git push -u origin HEAD", `gh pr create --title "<b>&'" --body x`);
  const n = now(p);
  assert.equal(n.v.prs[0].title, "<b>&'");
  put(p, edit("notes.txt", "<u>hello</u>\n"));
  for (const html of [prCard(n), statusLine(n.v), coachCard(p), firstBoard(now(p)), filesPanel(now(p), "notes.txt"), whoHTML(n, "laptop")]) {
    assert.doesNotMatch(html, /<b>(&'|&amp;&#39;)|<u>/);
  }
  assert.match(prCard(n), /&lt;b&gt;&amp;&#39;/);
  assert.match(filesPanel(now(p), "notes.txt"), /&lt;u&gt;hello&lt;\/u&gt;/);
  assert.match(firstBoard(now(p)), /&lt;b&gt;&amp;&#39;/); // the commit's subject
});

const LONG = "a-very-long-branch-name-that-somebody-really-picked-one-day-ok";
test("a long branch name keeps its full text in the tooltip", () => {
  const p = at("push", `git switch -c ${LONG}`);
  const r = now(p).v.repos.find((x) => x.place === "laptop"), tag = tagsOf(r).find((t) => t.name === LONG);
  assert.match(tagHTML(tag, "laptop"), new RegExp(`data-name="${LONG}"[^>]*data-tip="[^"]*${LONG}`));
  assert.match(statusLine(now(p).v), new RegExp(`<b[^>]*data-tip="${LONG}"`));
});

test("a remote label's own words do not guess whose branch it is", () => {
  for (const name of ["origin/main", "upstream/main", "mine/main"]) {
    const [, tip] = /data-tip="([^"]*)"/.exec(tagHTML({ kind: "remote", name, id: "1".repeat(40), here: false }, "laptop"));
    assert.match(tip, new RegExp(`^${name}: what your laptop remembers`));
    assert.doesNotMatch(tip, /fork|original/, "the address decides that, not the name");
  }
});

test("the status line says where you are, what differs and what changed", () => {
  const say = (p) => visibleText(statusLine(now(p).v)).replace(/ ,/g, ",");
  assert.equal(say(play(FIRST)), "");
  assert.equal(say(at("cd")), "main, up to date with origin/main, nothing changed");
  assert.equal(say(at("typo")), "fix-typo, not linked to a branch on GitHub, nothing changed");
  assert.equal(say(showMe(at("typo"))), "fix-typo, not linked to a branch on GitHub, 1 file changed");
  assert.equal(say(showMe(at("stage"))), "fix-typo, not linked to a branch on GitHub, 1 file staged");
  assert.equal(say(showMe(at("review"))), "fix-typo, 1 ahead of origin/fix-typo, nothing changed");
  assert.equal(say(showMe(at("rebase"))), "fix-typo, 4 ahead of and 2 behind origin/fix-typo, nothing changed");
  assert.match(say(at("typo", "git switch --detach HEAD~1", "touch a.txt b.txt")), /^on commit [0-9a-f]{7}, not on a branch, 2 files changed$/);
});

test("the banner shows the ways out, and nothing when all is well", () => {
  assert.equal(banner(now(at("branch"))), "");
  assert.equal(banner(now(play(FIRST))), "");
  const detached = banner(now(at("branch", "git switch --detach HEAD~1")));
  assert.match(detached, /data-run="git switch main"/);
  assert.match(banner(now(at("push", "git switch --detach HEAD~1"))), /data-run="git switch fix-typo"/);
  const p = at("branch", "git switch -c a");
  const change = (text) => { put(p, edit("README.md", text)); put(p, 'git commit -am "x"'); };
  change("one\n");
  put(p, "git switch main");
  change("two\n");
  put(p, "git rebase a");
  const stuck = banner(now(p));
  assert.match(stuck, /README\.md/);
  assert.match(stuck, /data-run="git rebase --abort"/);
  assert.doesNotMatch(stuck, /--continue"/); // it cannot work yet
  put(p, edit("README.md", "three\n"));
  put(p, "git add README.md");
  assert.match(banner(now(p)), /data-run="git rebase --continue"/);
  assert.match(banner(now(p)), /data-run="git rebase --abort"/);
});

test("the coach card shows the step's words, command, meanings and buttons", () => {
  const html = coachCard(play(FIRST)), text = visibleText(html);
  assert.match(html, /<h1[^>]*>Fork the project<\/h1>/);
  assert.match(text, /Step 1 of 21/);
  assert.match(text, /gh repo fork lumen-dev\/lumen/);
  for (const a of ["copy", "show", "restart"]) assert.match(html, new RegExp(`data-a="${a}"`));
  assert.doesNotMatch(html, /data-a="next"/);
  assert.match(html, /data-tip="make my own copy of a project on GitHub"[^>]*>repo fork</);
});

test("a step links to the book only when the book has a page for it", () => {
  const p = play(FIRST), link = /href="\.\.\/git\/([^"]+)\/">Read about it</;
  assert.equal(link.exec(coachCard(p, "clone:remotes fork:commits"))?.[1], "commits");
  assert.doesNotMatch(coachCard(p, "clone:remotes a-fork:commits"), link);
  assert.doesNotMatch(coachCard(p), link);
});

test("a won step says what happened and offers the next one", () => {
  const p = showMe(play(FIRST)), text = visibleText(coachCard(p));
  assert.match(text, /What just happened Every commit was copied/);
  assert.match(coachCard(p), /data-a="next"/);
  assert.match(text, /Next: Bring it to your laptop/);
  assert.match(visibleText(coachCard(showMe(at("upstream")))), /Chapter 2: Make a change/);
  assert.match(visibleText(coachCard(showMe(at("rejected")))), /Rejected, as planned/);
  const q = play(FIRST);
  put(q, "gh repo fork lumen-dev/lumen --clone");
  next(q);
  assert.match(visibleText(coachCard(q)), /You did this one already/);
});

test("a command that is meant to stop gets a title that says so", () => {
  const clash = { type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "Y", files: { "README.md": "y\n" } };
  const step = { ...FIRST.steps[nth("fetch")], id: "stop", chapter: 0, needs: [], before: undefined, stops: true, command: "git rebase upstream/main", goal: (n) => !!n.v.repos.find((r) => r.place === "laptop").op };
  const lesson = { ...FIRST, scenario: { ...FIRST.scenario, start: "cloned" }, steps: [step], setup: ["git switch -c mine", { type: "edit", path: "README.md", text: "x\n" }, "git commit -am X", clash, "git fetch upstream"] };
  assert.match(visibleText(coachCard(showMe(play(lesson)))), /Stopped, as planned/);
});

test("off the path, the coach says what is wrong and offers a restart", () => {
  const html = coachCard(at("upstream", "cd ~"));
  assert.match(html, /class="off"/);
  assert.match(visibleText(html), /You left the project folder\. Type cd lumen to go back in\./);
});

test("the last step lists the commands you learned, each one once", () => {
  const p = showMe(at("cleanup")), html = coachCard(p);
  const list = [...html.matchAll(/<li><code>([^<]+)<\/code><\/li>/g)].map((m) => m[1]);
  assert.equal(new Set(list).size, list.length);
  for (const c of ["gh repo fork", "git clone", "cd", "git remote add", "git switch -c", "git commit -m", "git push -u", "gh pr create", "git rebase", "git push --force-with-lease", "git branch -d"]) assert.ok(list.includes(c), c);
  assert.doesNotMatch(html, /data-a="next"/);
});

test("the branch name in the text is the learner's", () => {
  const p = at("push", "git switch -c mine");
  assert.match(visibleText(coachCard(p)), /git push -u origin mine/);
});

test("the pull request card shows its state, commits and the last review", () => {
  assert.equal(prCard(now(at("pr"))), "");
  const text = (p) => visibleText(prCard(now(p))).replace(/ ,/g, ",");
  assert.match(text(showMe(at("pr"))), /Open Fix typo in README Pull request #1 From you:fix-typo into main, 1 commit$/);
  assert.match(text(at("review")), /Mira Chen: Nice! The title has a typo as well\./);
  assert.match(text(at("fetch")), /2 commits/);
  assert.match(text(at("merged")), /^Merged/);
  assert.match(text(at("review", "gh pr close 1")), /^Closed/);
});

test("the files panel lists every file, and marks what changed", () => {
  const p = at("typo"), panel = (open = "README.md") => filesPanel(now(p), open, stepOf(p).edit);
  for (const f of ["README.md", "docs/setup.md", "src/router.js", "src/server.js"]) assert.match(panel(), new RegExp(`data-file="${f}"`));
  assert.match(panel(), /<button[^>]*data-a="fix"[^>]*>teh<\/button>/);
  assert.doesNotMatch(panel("src/server.js"), /data-a="fix"/);
  showMe(p);
  assert.doesNotMatch(panel(), /data-a="fix"/);
  assert.match(panel(), /class="fresh"[^>]*>Lumen is the small web server\./);
  assert.match(panel(), /data-drag="file:README.md"/);
  put(p, "git add README.md");
  assert.match(panel(), /data-drag="staged:README.md"/);
  assert.doesNotMatch(panel(), /data-drag="file:README.md"/);
  put(p, edit("src/server.js", null));
  put(p, "touch new.txt");
  assert.match(visibleText(panel()), /server\.js deleted/);
  assert.match(visibleText(panel()), /new\.txt new/);
  assert.match(visibleText(filesPanel(now(p), "gone.txt")), /Lumen is the small/); // a file that is gone shows the README
});

test("the first board draws the original's commits, and two empty places", () => {
  const html = firstBoard(now(play(FIRST)));
  for (const size of ["roomy", "snug"]) assert.equal([...html.matchAll(new RegExp(`class="ginner ${size}"`, "g"))].length, 1);
  assert.equal([...html.matchAll(/class="commit"/g)].length, 6); // 3 commits, once for each size
  assert.match(visibleText(html), /Your fork goes here/);
  assert.match(visibleText(html), /Nothing cloned yet/);
  assert.match(html, /id="original"[^>]*data-drop="place:original"/);
});

test("the first board is only a picture: the app brings what drags, menus and tooltips need", () => {
  const html = firstBoard(now(play(CONFLICTS)));
  assert.equal([...html.matchAll(/ data-[a-z]+="/g)].length, 3); // the three places themselves
  assert.match(html, /aria-label="Commit [0-9a-f]{7}: Say how to start fast, in your fork"/);
  assert.match(visibleText(html), /quick-start/);
});

test("the last card leads on: to the next lesson, or to the playground", () => {
  const end = (lesson) => { const p = play(lesson, lesson.steps.length - 1); for (const i of ownInputs(p)) put(p, i); return coachCard(p); };
  assert.match(end(FIRST), /<a class="pill" href="\.\.\/conflicts\/">Lesson 2: Fix a conflict<\/a>/);
  assert.equal(FIRST.then.name, `Lesson 2: ${CONFLICTS.title}`);
  assert.equal(FIRST.then.id, CONFLICTS.id);
  assert.match(end(CONFLICTS), /<a class="pill" href="\.\.\/playground\/">Open the playground<\/a>/);
});

test("the words for a finger say what to tap, and where it is", () => {
  const words = (what, onto = "next") => tapWords({ what, onto }, "fix-typo");
  assert.equal(words("repo:original"), "Or tap <b>lumen-dev/lumen</b> on the board, and choose.");
  assert.equal(words("repo:fork"), "Or tap <b>you/lumen</b> on the board, and choose.");
  assert.equal(words("ref:laptop:{branch}", "place:fork"), "Or tap the <b>fix-typo</b> label on your laptop, and choose. Or hold it, then drag.");
  assert.equal(words("ref:fork:{branch}"), "Or tap the <b>fix-typo</b> label on your fork, and choose. Or hold it, then drag.");
  assert.equal(words("ref:laptop:{branch}", "label:upstream/main"), "Or tap the <b>upstream/main</b> label on your laptop, and choose.");
  assert.equal(words("file:README.md"), "Or tap <b>README.md</b> in Changed, and choose. Or hold it, then drag.");
  assert.equal(words("staged:README.md"), "Or tap <b>README.md</b> in Staged, and choose. Or hold it, then drag.");
});

test("the card has the words for a mouse and the words for a finger", () => {
  const html = coachCard(play(FIRST, 0));
  assert.match(html, /<span class="mouse">Or drag /);
  assert.match(html, /<span class="touch">Or tap /);
});
