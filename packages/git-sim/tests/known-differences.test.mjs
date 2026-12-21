import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { act, createWorld, exec } from "./helpers/sim.mjs";
import { CLONED, GITHUB, MIRA, fresh, text, SETUP } from "./helpers/seed.mjs";
import { world, edit, rm, take } from "./helpers/parity.mjs";
import { typo, tinyAfterTypo, port, guide, c, clash } from "./helpers/steps.mjs";

const said = (w, line) => text(exec(w, line));
const forked = ["git switch -c fix", typo, c("Fix a typo"), "git switch main", port, c("Change the port")];

// One test per bullet of "Known differences" in README.md. Each pins what the simulator does.
const PINNED = {
  "No editor.": () => {
    const w = world([typo, "git add ."]);
    assert.equal(exec(w, "git commit").err, "sim.no-editor");
    assert.equal(exec(w, "git commit --amend").err, "sim.no-editor");
  },
  "Squash needs a message.": () => {
    const w = world([...forked, "git merge --squash fix"]);
    assert.equal(exec(w, "git commit").err, "sim.no-editor");
    assert.equal(exec(w, 'git commit -m "Take the fix"').code, 0);
  },
  "No rename detection.": () => {
    const w = world([rm("docs/setup.md"), edit("docs/guide.md", SETUP), "git add -A"]);
    assert.equal(said(w, "git status -s"), "A  docs/guide.md\nD  docs/setup.md");
    const moved = world(["git switch -c moved", rm("docs/setup.md"), edit("docs/guide.md", SETUP), "git add -A", 'git commit -m "Move the guide"', "git switch main", guide, c("Say set up")]);
    const r = exec(moved, "git merge moved");
    assert.equal(r.code, 1); // git merges this cleanly into docs/guide.md
    assert.match(text(r), /^CONFLICT \(modify\/delete\): docs\/setup\.md/m);
  },
  "Files in conflict in a diff.": () => {
    assert.equal(said(world([...clash, "git merge fix"]), "git diff"), "* Unmerged path README.md");
    const shown = said(world([...forked, "git merge fix"]), "git show HEAD");
    assert.match(shown, /^Merge: /m);
    assert.doesNotMatch(shown, /^diff /m);
  },
  "No hint lines.": () => {
    const r = exec(world(clash), "git cherry-pick fix");
    assert.equal(r.err, "pick.conflict");
    assert.doesNotMatch(text(r), /^hint:/m);
    assert.equal(said(fresh(), "git switch --detach HEAD~1"), "HEAD is now at 8239b10 Add the router");
  },
  "Plain names only.": () => {
    const w = fresh();
    for (const path of ["my file.txt", ".git/x", ".gitignore", "constructor"]) assert.equal(act(w, edit(path, "x\n")).err, "sim.bad-path", path);
    assert.equal(exec(w, "git branch a+b").err, "sim.bad-branch-name");
  },
  "Clean text only.": () => {
    const w = fresh();
    act(w, edit("a.txt", "a\r\nb"));
    assert.equal(w.repos.laptop.work.files["a.txt"], "a\nb\n");
    assert.equal(act(w, edit("big.txt", "x\n".repeat(400))).code, 0);
    assert.equal(act(w, edit("big.txt", "x\n".repeat(401))).err, "sim.file-too-big");
  },
  "Merges it cannot follow.": () => {
    const crossed = world([...forked, "git merge --no-ff fix", "git switch fix", "git merge --no-ff main~1", "git switch main"]);
    assert.equal(exec(crossed, "git merge fix").err, "sim.not-supported");
    assert.equal(exec(world(forked), "git merge fix main").err, "sim.not-supported");
    const folder = world(["git switch -c fix", rm("docs/setup.md"), "git add -A", edit("docs", "a file now\n"), "git add docs", 'git commit -m "Make docs a file"', "git switch main", guide, c("Say set up")]);
    assert.equal(exec(folder, "git merge fix").err, "sim.not-supported");
  },
  "Free text in diffs.": () => {
    const w = world([edit("r.txt", "c\n\n}\n\nc\na\nc\n"), "git add r.txt", 'git commit -m "Repeat"', edit("r.txt", "c\n}\n}\na\n\n}\n}\n")]);
    const ours = said(w, "git diff").split("\n").slice(4).join("\n");
    assert.equal(ours, "@@ -1,7 +1,7 @@\n c\n-\n }\n-\n-c\n+}\n a\n-c\n+\n+}\n+}");
    assert.notEqual(ours, "@@ -1,7 +1,7 @@\n c\n+}\n+}\n+a\n \n }\n-\n-c\n-a\n-c\n+}"); // what git 2.56 prints for the same change
  },
  "Commands and flags that are missing.": () => {
    const missing = [["git tag v1", "git tag"], ["git log --graph", "--graph"], ["git rebase -i HEAD~1", "interactive"], ["git stash -u", "-u"], ["git stash show", "show"],
      ["git cherry-pick -x HEAD", "-x"], ["git cherry-pick HEAD~2..HEAD", "a..b"], ["git merge --allow-unrelated-histories fix", "--allow-unrelated-histories"],
      ["git log ORIG_HEAD", "ORIG_HEAD"], ["git switch @{-1}", "@{-1}"], ["git show HEAD:README.md", "HEAD:README.md"], ["git log :/router", ":/router"],
      ["git show HEAD^{commit}", "HEAD^{commit}"], ["git log HEAD@{yesterday}", "dates"]];
    for (const [line, named] of missing) {
      const r = exec(world(forked), line);
      assert.match(r.err, /^sim\./, line);
      assert.ok(text(r).includes(named), `${line}: ${text(r)}`);
    }
  },
  "Only HEAD has a reflog.": () => {
    const w = world(forked);
    for (const line of ["git log -n 1 @{1}", "git reset --hard main@{1}"]) assert.equal(exec(w, line).err, "sim.not-yet", line);
    assert.equal(exec(w, "git log -n 1 HEAD@{1}").code, 0);
    exec(w, "git switch --detach HEAD");
    assert.equal(exec(w, "git log -n 1 @{1}").code, 0);
  },
  "Typo suggestions are shorter.": () => {
    assert.equal(said(fresh(), "git dif").split("\n").slice(2).join("\n"), "The most similar command is\n\tdiff");
    assert.equal(said(fresh(), "git stat").split("\n").slice(3).join(" "), "\tstatus \tstash \tstage");
    assert.equal(said(fresh(), "git sw"), "git: 'sw' is not a git command. See 'git --help'.");
  },
  "Short notes instead of usage text.": () => {
    const r = exec(fresh(), "git branch a b c");
    assert.equal(r.err, "sim.not-supported");
    assert.equal(r.lines.length, 1);
  },
  "Ambiguous names warn less.": () => {
    const w = world(["git branch baa2e5a HEAD~1"]);
    assert.match(said(w, "git log --oneline -n 1 baa2e5a"), /^warning: refname 'baa2e5a' is ambiguous\.$/m);
    assert.doesNotMatch(said(w, "git reset --soft baa2e5a"), /warning/);
  },
  "One operation at a time.": () => {
    const w = world([...clash, "git merge fix", take("README.md", "theirs"), "git add ."]);
    assert.equal(exec(w, "git cherry-pick fix").err, "sim.not-supported");
    // A revert stopped on a conflict, solved by keeping HEAD's text, so nothing is left to commit.
    const kept = world([typo, c("Fix a typo"), tinyAfterTypo, c("Say tiny"), "git revert HEAD~1", take("README.md", "ours"), "git add ."]);
    assert.equal(kept.repos.laptop.work.op.kind, "revert");
    assert.equal(exec(kept, "git merge HEAD~1").err, "sim.not-supported");
    assert.equal(exec(kept, "git rebase HEAD~1").err, "sim.not-supported");
    assert.equal(exec(world([...clash, "git merge fix"]), "git cherry-pick fix~1 fix").err, "sim.not-supported");
    // An empty pick waits, and a revert that would stop on a conflict is refused.
    const waits = world(["git switch -c fix", typo, c("Fix a typo"), port, c("Change the port"), "git switch main", "git merge fix", tinyAfterTypo, c("Say tiny"), "git cherry-pick fix"]);
    assert.equal(exec(waits, "git revert fix~1").err, "sim.not-supported");
  },
  "An untracked file in a rebase's way.": () => {
    const w = world(["git switch -c fix", edit("new.txt", "n\n"), "git add new.txt", c("Add new"), rm("new.txt"), c("Drop new"), "git switch main", port, c("Port"), "git switch fix", edit("new.txt", "mine\n")]);
    const before = JSON.stringify(w.repos);
    assert.equal(exec(w, "git rebase main").err, "sim.not-supported");
    assert.equal(JSON.stringify(w.repos), before);
  },
  "Git runs in the top folder only.": () => {
    const w = createWorld(CLONED);
    assert.equal(exec(w, "cd src").err, "sim.not-supported");
    assert.equal(w.cwd, "/home/you/lumen");
  },
  "Pretend gh.": () => {
    const w = createWorld(GITHUB), original = w.repos["lumen-dev/lumen"];
    original.refs["refs/heads/dev"] = original.refs["refs/heads/main"]; // a second branch on the original
    exec(w, "gh repo fork lumen-dev/lumen");
    assert.deepEqual(Object.keys(w.repos["you/lumen"].refs).sort(), ["refs/heads/dev", "refs/heads/main"]);
    assert.equal(exec(createWorld(CLONED), "gh repo sync").err, "sim.not-supported");
  },
  "Few `remote:` lines.": () => {
    const made = ["git switch -c fix", typo, c("Fix a typo")];
    assert.match(said(world(made, CLONED), "git push -u origin fix"), /^remote: Create a pull request for 'fix' on GitHub by visiting:$/m);
    assert.doesNotMatch(said(world([...made, "git push -u origin fix", port, c("Port")], CLONED), "git push"), /remote:/);
  },
  "One folder name.": () => {
    assert.equal(exec(world(["gh repo fork lumen-dev/lumen"], GITHUB), "git clone https://github.com/you/lumen.git mine").err, "sim.not-supported");
  },
  "No keys or sign-in.": () => {
    assert.equal(exec(world(["gh repo fork lumen-dev/lumen"], GITHUB), "git clone git@github.com:you/lumen.git").code, 0);
  },
  "Merges on GitHub.": () => {
    const w = world(["git switch -c fix", typo, c("Fix a typo"), "git push -u origin fix", "gh pr create --fill", { type: "merge-pr", pr: 1, by: "mira", how: "merge" }], CLONED);
    assert.equal(w.objects[w.repos["lumen-dev/lumen"].refs["refs/heads/main"]].committer.name, MIRA.name);
  },
  "pull --rebase uses the merge base.": () => {
    const rewound = ["git push", "--force", "origin", "HEAD~2:main"].join(" "); // origin's main goes back two commits
    const w = world([typo, c("Fix a typo"), "git push origin main", port, c("Port"), rewound], CLONED);
    assert.equal(exec(w, "git pull --rebase").code, 0);
    assert.match(said(w, "git log --oneline -2"), /Fix a typo/); // git leaves this commit out: the label's reflog shows it was dropped upstream
  },
};

for (const [title, body] of Object.entries(PINNED)) test(`known difference: ${title}`, body);

test("the README lists exactly the pinned differences", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const section = readme.split("## Known differences")[1].split(/\n## /)[0];
  const titles = section.split("\n").filter((l) => l.startsWith("- ")).map((l) => (/^- \*\*(.+?)\*\*/.exec(l) ?? [])[1]);
  assert.deepEqual(titles, Object.keys(PINNED));
});
