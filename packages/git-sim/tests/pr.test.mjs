import { test } from "node:test";
import assert from "node:assert/strict";
import { act, exec, resolve, snapshot, view } from "./helpers/sim.mjs";
import { world } from "./helpers/parity.mjs";
import { CLONED, README, text } from "./helpers/seed.mjs";
import { c, port, typo } from "./helpers/steps.mjs";

const OPENED = ["git switch -c fix", typo, c("Fix a typo"), "git push -u origin fix", "gh pr create --fill"];
const opened = () => world(OPENED, CLONED);

test("gh pr create needs a pushed branch, then opens #1 against the original's main", () => {
  const w = world(["git switch -c fix", typo, c("Fix a typo")], CLONED);
  const first = exec(w, "gh pr create --fill");
  assert.equal(first.code, 1); assert.match(text(first), /must first push the current branch/);
  exec(w, "git push -u origin fix");
  const r = exec(w, "gh pr create --fill");
  assert.equal(r.code, 0); assert.match(text(r), /Creating pull request for you:fix into main in lumen-dev\/lumen/); assert.match(text(r), /pull\/1$/);
  assert.deepEqual(r.events.filter((e) => e.type === "pr"), [{ type: "pr", number: 1, change: "opened" }]);
  assert.deepEqual(view(w).prs[0], { number: 1, title: "Fix a typo", state: "open", by: "you", head: "you:fix", base: "main", commits: [resolve(w, "fix")], mergeable: true, reviews: [] });
  const again = exec(w, "gh pr create --fill");
  assert.equal(again.code, 1); assert.match(text(again), /already exists/);
});

test("--fill with several commits takes the branch name and lists the subjects", () => {
  const w = world(["git switch -c fix_the-readme", typo, c("Fix a typo"), port, c("Change the port"), "git push -u origin fix_the-readme", "gh pr create --fill"], CLONED);
  const pr = w.github.prs[0];
  assert.equal(pr.title, "Fix the readme"); assert.equal(pr.body, "- Fix a typo\n- Change the port");
  assert.deepEqual(view(w).prs[0].commits, [resolve(w, "HEAD~1"), resolve(w, "HEAD")]);
});

test("a push to the PR's branch updates it, and a review is recorded", () => {
  const w = world([...OPENED, port, c("Change the port")], CLONED);
  const r = exec(w, "git push");
  assert.deepEqual(r.events.filter((e) => e.type === "pr"), [{ type: "pr", number: 1, change: "updated" }]);
  assert.equal(view(w).prs[0].commits.length, 2);
  const rv = act(w, { type: "review", pr: 1, by: "mira", state: "approve", text: "Looks good." });
  assert.equal(rv.code, 0); assert.deepEqual(rv.events, [{ type: "pr", number: 1, change: "review" }]);
  assert.deepEqual(view(w).prs[0].reviews, [{ by: "mira", state: "approve", text: "Looks good.", time: w.clock }]);
  assert.match(text(exec(w, "gh pr view")), /mira approved: Looks good\./);
  assert.match(text(exec(w, "gh pr status")), /Approved/);
  const before = snapshot(w);
  for (const bad of [{ type: "review", pr: 9, by: "mira", state: "approve", text: "x" }, { type: "review", pr: 1, by: "nobody", state: "approve", text: "x" },
    { type: "review", pr: 1, by: "mira", state: "maybe", text: "x" }]) assert.equal(act(w, bad).err, "sim.bad-action");
  assert.equal(snapshot(w).replace(/"clock":\d+/, ""), before.replace(/"clock":\d+/, ""));
});

test("gh pr create on main, and without a title or --fill, say what to do", () => {
  const w = world([], CLONED);
  const onMain = exec(w, "gh pr create --fill");
  assert.equal(onMain.code, 1); assert.match(text(onMain), /git switch -c/);
  const w2 = world(["git switch -c fix", typo, c("Fix a typo"), "git push -u origin fix"], CLONED);
  const bare = exec(w2, "gh pr create");
  assert.equal(bare.code, 1); assert.match(text(bare), /--fill/);
  const titled = exec(w2, "gh pr create -t 'Fix the typo' -b 'It said teh.'");
  assert.equal(titled.code, 0); assert.equal(w2.github.prs[0].title, "Fix the typo"); assert.equal(w2.github.prs[0].body, "It said teh.");
});

test("a PR that conflicts with main is not mergeable", () => {
  const w = opened();
  act(w, { type: "push", by: "mira", repo: "lumen-dev/lumen", branch: "main", message: "Say hello", files: { "README.md": README.replace("teh small", "a hello") } });
  assert.equal(view(w).prs[0].mergeable, false);
});

test("gh pr view, list and checkout of a number that does not exist", () => {
  const w = opened();
  assert.match(text(exec(w, "gh pr list")), /#1\s+Fix a typo\s+you:fix/);
  for (const line of ["gh pr view 7", "gh pr checkout 7"]) { const r = exec(w, line); assert.equal(r.code, 1, line); assert.match(text(r), /could not find pull request #7/); }
  exec(w, "git switch main");
  const none = exec(w, "gh pr view");
  assert.equal(none.code, 1); assert.match(text(none), /no pull requests found for branch "main"/);
});

test("gh pr checkout with no remote for the PR's fork names the remote to add", () => {
  const w = opened();
  exec(w, "git switch main"); exec(w, "git branch -D fix"); exec(w, "git remote remove origin");
  const r = exec(w, "gh pr checkout 1");
  assert.equal(r.err, "sim.not-supported"); assert.match(text(r), /git remote add .*https:\/\/github\.com\/you\/lumen\.git/);
});
