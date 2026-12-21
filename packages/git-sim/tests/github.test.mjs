import { test } from "node:test";
import assert from "node:assert/strict";
import { act, exec, resolve, view } from "./helpers/sim.mjs";
import { world } from "./helpers/parity.mjs";
import { CLONED, MIRA, README, YOU, text } from "./helpers/seed.mjs";
import { c, port, typo } from "./helpers/steps.mjs";

const OPENED = ["git switch -c fix", typo, c("Fix a typo"), port, c("Change the port"), "git push -u origin fix", "gh pr create --fill"];
const clash = { type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "Say hello", files: { "README.md": README.replace("teh small", "a hello") } };
const tip = (w, slug, b = "main") => w.repos[slug].refs[`refs/heads/${b}`];
const commit = (w, id) => w.objects[id];

test("merge-pr makes GitHub's merge commit, and the PR keeps its commits", () => {
  const w = world(OPENED, CLONED);
  const ids = view(w).prs[0].commits, base = tip(w, "lumen-dev/lumen");
  const r = act(w, { type: "merge-pr", pr: 1, by: "mira", how: "merge" });
  assert.equal(r.code, 0);
  assert.ok(r.events.some((e) => e.type === "pr" && e.number === 1 && e.change === "merged"));
  const id = tip(w, "lumen-dev/lumen"), m = commit(w, id);
  assert.deepEqual(m.parents, [base, tip(w, "you/lumen", "fix")]);
  assert.equal(m.message, "Merge pull request #1 from you/fix\n\nFix\n");
  assert.equal(m.author.name, MIRA.name); assert.equal(m.committer.name, MIRA.name); assert.equal(m.author.time, w.clock);
  assert.deepEqual(w.github.prs[0].merged, { id, how: "merge", by: "mira" });
  assert.equal(view(w).prs[0].state, "merged"); assert.deepEqual(view(w).prs[0].commits, ids);
  assert.ok(tip(w, "you/lumen", "fix"), "the head branch stays");
});

test("squash makes one commit by the PR's author; rebase copies each commit", () => {
  const sq = world(OPENED, CLONED);
  act(sq, { type: "merge-pr", pr: 1, by: "mira", how: "squash" });
  const s = commit(sq, tip(sq, "lumen-dev/lumen"));
  assert.equal(s.parents.length, 1); assert.equal(s.message, "Fix (#1)\n\n- Fix a typo\n- Change the port\n");
  assert.equal(s.author.name, YOU.name); assert.equal(s.committer.name, MIRA.name);
  assert.equal(s.tree, commit(sq, tip(sq, "you/lumen", "fix")).tree);
  const rb = world(OPENED, CLONED);
  const before = view(rb).prs[0].commits.map((id) => commit(rb, id));
  act(rb, { type: "merge-pr", pr: 1, by: "mira", how: "rebase" });
  const top = commit(rb, tip(rb, "lumen-dev/lumen")), under = commit(rb, top.parents[0]);
  assert.deepEqual([under.message, top.message], before.map((b) => b.message));
  assert.deepEqual(top.author, before[1].author); assert.equal(top.committer.name, MIRA.name); assert.equal(top.committer.time, rb.clock);
});

test("a conflicting PR cannot be merged and stays open", () => {
  const w = world([...OPENED, clash], CLONED);
  const was = tip(w, "lumen-dev/lumen");
  const r = act(w, { type: "merge-pr", pr: 1, by: "mira", how: "merge" });
  assert.equal(r.code, 1); assert.equal(r.err, "gh.not-mergeable");
  assert.equal(w.github.prs[0].state, "open"); assert.equal(tip(w, "lumen-dev/lumen"), was);
  const g = exec(w, "gh pr merge 1 --merge");
  assert.equal(g.code, 1); assert.match(text(g), /Pull request #1 is not mergeable: the merge commit cannot be cleanly created\./);
});

test("closing a PR keeps its branch, and a closed or merged PR takes no more", () => {
  const w = world(OPENED, CLONED);
  const r = act(w, { type: "close-pr", pr: 1, by: "mira" });
  assert.equal(r.code, 0); assert.deepEqual(r.events, [{ type: "pr", number: 1, change: "closed" }]);
  assert.equal(w.github.prs[0].state, "closed"); assert.ok(tip(w, "you/lumen", "fix"));
  assert.equal(act(w, { type: "merge-pr", pr: 1, by: "mira", how: "merge" }).err, "gh.pr-not-open");
  for (const bad of [{ type: "merge-pr", pr: 1, by: "nobody", how: "merge" }, { type: "merge-pr", pr: 2, by: "mira", how: "merge" }, { type: "close-pr", pr: 9, by: "mira" }]) {
    assert.equal(act(world(OPENED, CLONED), bad).err, "sim.bad-action");
  }
  assert.equal(act(world(OPENED, CLONED), { type: "merge-pr", pr: 1, by: "mira", how: "fast" }).err, "sim.bad-action");
});

test("gh pr merge and gh pr close act for you, and say who you act as", () => {
  const w = world(OPENED, CLONED);
  const none = exec(w, "gh pr merge 1");
  assert.equal(none.code, 1); assert.match(text(none), /--merge, --rebase, or --squash/);
  const m = exec(w, "gh pr merge 1 --squash");
  assert.equal(m.code, 0); assert.match(text(m), /Squashed and merged pull request #1/); assert.match(text(m), /mira/);
  assert.equal(w.github.prs[0].merged.how, "squash");
  const again = exec(w, "gh pr close 1");
  assert.equal(again.code, 1); assert.match(text(again), /already merged/);
  const w2 = world(OPENED, CLONED);
  assert.match(text(exec(w2, "gh pr close 1")), /Closed pull request #1/); assert.equal(w2.github.prs[0].state, "closed");
});

test("gh repo sync: fast-forward, diverged needs --force, and no name gives a note", () => {
  const w = world([clash], CLONED);
  const r = exec(w, "gh repo sync you/lumen");
  assert.equal(r.code, 0); assert.equal(tip(w, "you/lumen"), tip(w, "lumen-dev/lumen"));
  assert.ok(r.events.some((e) => e.type === "transfer" && e.from === "lumen-dev/lumen" && e.to === "you/lumen"));
  const d = world([typo, c("Fix a typo"), "git push origin main", clash], CLONED);
  const no = exec(d, "gh repo sync you/lumen");
  assert.equal(no.code, 1); assert.match(text(no), /can't sync because there are diverging changes; use --force/);
  assert.equal(exec(d, "gh repo sync you/lumen --force").code, 0); assert.equal(tip(d, "you/lumen"), tip(d, "lumen-dev/lumen"));
  const bare = exec(w, "gh repo sync");
  assert.equal(bare.err, "sim.not-supported"); assert.match(text(bare), /gh repo sync you\/lumen.*git pull upstream main/s);
  assert.equal(exec(w, "gh repo sync lumen-dev/lumen").code, 1);
  assert.equal(resolve(w, "HEAD"), resolve(w, "origin/main"), "the laptop does not move");
});
