import { parity, edit, rm, take } from "../helpers/parity.mjs";
import { typo, name, tiny, docs, port, port2, guide, c, clash } from "../helpers/steps.mjs";

// Branch fix has two commits (typo, guide) and main has one (port). You are on fix. Nothing clashes.
const two = ["git switch -c fix", typo, c("Fix a typo"), guide, c("Rename the guide"), "git switch main", port, c("Change the port"), "git switch fix"];
// Fix has two commits. The first one (typo) clashes with main (tiny). You are on fix.
const stuck = [...clash, "git switch fix", guide, c("Rename the guide")];

parity("rebase: move two commits onto a main that moved", [...two, "git rebase main", "git log --oneline", "git log", "git reflog", "git status", "git rebase main", "git log --oneline --all"]);
parity("rebase: nothing to do, and a branch that is only behind", ["git switch -c fix", "git rebase main", "git switch main", port, c("Change the port"), "git switch fix", "git rebase main",
  "git log --oneline -n 2", "git rebase nope", "git rebase", "git rebase --continue", "git rebase --abort", "git rebase --skip"]);
parity("rebase: a conflict, then --continue", [...stuck, "git rebase main", "git status", "git status -s", "git log --oneline -n 3", "git rebase --continue", take("README.md", "theirs"),
  "git add README.md", "git status", "git rebase --continue", "git log --oneline", "git status", "git reflog"]);
parity("rebase: --abort puts everything back", [...stuck, "git rebase main", "git rebase --abort", "git status", "git log --oneline", "git reflog"]);
parity("rebase: --skip drops the commit that clashes", [...stuck, "git rebase main", "git rebase --skip", "git log --oneline", "git status"]);
parity("rebase: fixing it the way main has it makes the commit go away", [...stuck, "git rebase main", take("README.md", "ours"), "git add .", "git status", "git rebase --continue", "git log --oneline", "git status"]);
parity("rebase: a commit that is already on main is left out", [...two, "git switch main", "git cherry-pick fix~1", "git switch fix", "git rebase main", "git log --oneline", "git log --oneline --all"]);
parity("rebase --onto", ["git switch -c a", typo, c("A1"), "git switch -c b", guide, c("B1"), port, c("B2"), "git rebase --onto main a", "git log --oneline", "git log --oneline --all", "git rebase --onto nope a", "git rebase --onto main"]);
parity("rebase: a merge commit in the way is flattened", ["git switch -c fix", typo, c("Fix a typo"), "git switch -c side main", guide, c("Rename the guide"), "git switch fix", "git merge side",
  "git switch main", port, c("Change the port"), "git switch fix", "git rebase main", "git log --oneline"]);
parity("rebase on no branch", [...two, "git switch --detach fix", "git rebase main", "git status", "git log --oneline -n 3", "git branch"]);
parity("rebase: wrong turns before and in the middle", [...stuck, name, "git rebase main", "git add .", "git rebase main", "git reset --hard", "git rebase main", "git switch main", "git commit -m x",
  "git merge main", "git rebase main", "git branch -d fix", "git reset --hard", "git status", "git rebase --continue", "git status", "git rebase --abort", "git status"]);

// Fix has three commits. Only the middle one (typo) clashes with main.
const middle = ["git switch -c fix", port, c("Change the port"), typo, c("Fix a typo"), guide, c("Rename the guide"), "git switch main", tiny, c("Say tiny"), "git switch fix"];
parity("rebase: three commits, the middle one clashes", [...middle, "git rebase main", "git status", "git log --oneline -n 3", take("README.md", "theirs"), "git add .", "git rebase --continue",
  "git log --oneline", "git reflog -n 6"]);
parity("rebase: finishing a stopped commit with git commit", [...stuck, "git rebase main", take("README.md", "both"), "git add .", 'git commit -m "Keep both"', "git status", "git log -n 1",
  "git rebase --continue", "git log --oneline", "git reflog -n 4"]);
parity("rebase: other commands in the middle", [...stuck, "git rebase main", "git cherry-pick main", "git revert HEAD", "git merge --abort", "git cherry-pick --abort", "git rebase --skip",
  "git status", "git cherry-pick --continue", "git log --oneline -n 3"]);
parity("rebase: a branch that is only behind jumps ahead", ["git switch -c fix", "git switch main", port, c("Change the port"), guide, c("Rename the guide"), "git switch fix", "git rebase main",
  "git log --oneline -n 3", "git reflog -n 3", "git status"]);
parity("rebase: git commit with no message in the middle", [...stuck, "git rebase main", take("README.md", "theirs"), "git add .", "git commit", "git log -n 1", "git reflog -n 2", "git rebase --continue",
  "git log --oneline -n 3"]);
parity("rebase: changes in the way, at the start and at --continue", [...stuck, "git rebase main", take("README.md", "theirs"), "git add .", edit("src/server.js", "x\n"), "git rebase --continue",
  "git status -s", "git restore src/server.js", "git rebase --continue", "git log --oneline -n 3", name, "git add .", port, "git rebase main", "git status -s"]);
parity("rebase on no branch: no word, up to date, a conflict, --abort", [...stuck, "git switch --detach fix", "git rebase", "git rebase fix~2", "git rebase main", "git status", "git branch",
  "git rebase --abort", "git reflog -n 3", "git status", "git switch --detach main", "git rebase fix~2"]);
parity("rebase: --quit, and options that do not go together", [...stuck, "git rebase --quit", "git rebase main", "git rebase --quit", "git status", "git log --oneline -n 2", "git reflog -n 2",
  "git switch fix", "git rebase --continue --abort", "git rebase --abort main", "git rebase main fix", "git status -s"]);
parity("rebase while a merge or a pick is stopped", [...clash, "git merge fix", "git rebase fix", "git status -s", take("README.md", "theirs"), "git add .", "git rebase fix", "git merge --abort",
  "git cherry-pick fix", take("README.md", "ours"), "git add .", "git rebase fix", "git status"]);
parity("rebase: a commit that becomes empty is dropped, an empty one is kept", ["git switch -c fix", typo, c("Fix a typo"), 'git commit --allow-empty -m "Nothing"', "git switch main", typo, port,
  c("Typo and port"), "git switch fix", "git rebase main", "git log --oneline -n 3", "git reflog -n 4"]);
parity("rebase: an untracked file in the way at the start", ["git switch -c fix", port, c("Change the port"), "git switch main", edit("notes.txt", "main notes\n"), "git add notes.txt",
  'git commit -m "Add notes"', "git switch fix", edit("notes.txt", "mine\n"), "git rebase main", "git status -s", "git log --oneline -n 2"]);
parity("rebase: branch commands and checkout in the middle", [...stuck, "git rebase main", "git branch", "git branch -f fix main", "git branch -m fix other", "git branch -m fix fix", "git branch -D fix",
  take("README.md", "theirs"), "git add .", "git checkout main", "git status", "git rebase --continue", "git log --oneline -n 4", "git status", "git reflog -n 5"]);
parity("rebase: status with a long list", ["git switch -c fix", port, c("Change the port"), guide, c("Rename the guide"), port2, c("Serve site"), docs, c("Point to the docs"), typo, c("Fix a typo"),
  "git switch main", tiny, c("Say tiny"), "git switch fix", "git rebase main", "git status", "git rebase --skip", "git log --oneline -n 6"]);
parity("rebase --onto a branch you already sit on", ["git switch -c a", typo, c("A1"), "git switch -c b", guide, c("B1"), port, c("B2"), "git rebase --onto a main", "git log --oneline -n 4", "git reflog -n 5"]);
parity("rebase: a merge commit whose side is older is flattened in graph order", ["git switch -c side", guide, c("Rename the guide"), "git switch main", "git switch -c fix", typo, c("Fix a typo"),
  "git merge side", "git switch main", port, c("Change the port"), "git switch fix", "git rebase main", "git log --oneline -n 3"]);
parity("rebase: an empty commit is kept even when upstream has one too", ["git switch -c fix", 'git commit --allow-empty -m "Mark fix"', "git switch main", 'git commit --allow-empty -m "Mark main"', port,
  c("Change the port"), "git switch fix", "git rebase main", "git log --oneline -n 4"]);
parity("a merge commit between onto and HEAD means the commits are copied again", ["git switch -c fix", typo, c("Fix a typo"), "git switch main", port, c("Change the port"), "git merge fix", docs, c("See docs"),
  "git rebase HEAD~2", "git log --oneline", "git rebase HEAD~1", "git merge --no-ff fix", "git switch --detach HEAD", "git rebase HEAD~1", "git log --oneline -n 2"]);
parity("--abort and --skip stop before they overwrite an untracked file", ["git switch -c fix", typo, c("Fix a typo"), edit("new.txt", "n\n"), "git add new.txt", c("Add new"), "git switch main", tiny, c("Say tiny"),
  "git switch fix", "git rebase main", edit("new.txt", "mine\n"), "git rebase --abort", "git status -s", rm("new.txt"), rm("src/router.js"), "git add src/router.js", edit("src/router.js", "x\n"),
  "git rebase --skip", "git status -s", "git rebase --abort", rm("src/router.js"), "git rebase --abort", "git status -s"]);

// Main merged two copies of one revert. Both sit on the commit that added notes.txt.
const twoReverts = [edit("notes.txt", "a note\n"), "git add notes.txt", 'git commit -m "Add notes"', "git revert --no-edit HEAD", "git switch -c again",
  "git commit --amend --no-edit", "git switch main", 'git merge --no-ff -m "Merge again" again'];
parity("a rebase starts after the commits it can keep, so an untracked file there is never in the way", [...twoReverts,
  edit("notes.txt", "my own note\n"), "git rebase HEAD~2", "git status", "git reflog -n 3", "git log --oneline -3"], { noRefusals: true });
parity("a commit the rebase kept still counts as done, and onto stays the commit asked for", ["git switch -c one", typo, c("Fix a typo"), "git switch main",
  "git switch -c two", tiny, c("Say tiny"), "git switch main", 'git merge --no-ff -m "Merge one" one', "git merge two", take("README.md", "ours"), "git add .",
  'git commit -m "Merge two"', "git rebase HEAD~2", "git status", "git reflog -n 2", "git rebase --abort", "git log --oneline -1"], { noRefusals: true });
// git checkout may change branches in the middle of a rebase, where git switch refuses.
const midway = (start) => ["git switch -c fix", typo, c("Fix a typo"), "git switch main", tiny, c("Say tiny"), start, "git rebase main", "git reset --hard", "git checkout main",
  "git rebase --abort", "git status", "git log --oneline --all", "git reflog -n 3"];
parity("abort of a rebase begun detached resets the branch checked out midway", midway("git switch --detach fix"), { noRefusals: true });
parity("abort of a rebase begun on a branch goes back to it and leaves the other one", midway("git switch fix"), { noRefusals: true });
// Git moves the branch at the end only if it is still where the rebase found it.
const stopped = [...clash, "git switch fix", "git rebase main", "git reset --hard"];
parity("a rebase cannot finish once its branch moved, and stays open until --abort", [...stopped, "git checkout fix", edit("x.txt", "x\n"), "git add x.txt", c("Add x"),
  "git rebase --skip", "git status", "git rebase --continue", "git rebase --abort", "git status", "git log --oneline -2 fix", "git reflog -n 4"], { noRefusals: true });
parity("a rebase cannot finish once its branch was renamed", [...stopped, "git checkout main", "git branch -m fix renamed", "git rebase --skip", "git status",
  "git branch -m renamed fix", "git rebase --skip", "git status", "git branch"], { noRefusals: true });
parity("abort with the rebased branch checked out midway logs the move in HEAD's reflog too", [...stopped, "git checkout fix", "git rebase --abort", "git status",
  "git reflog -n 3"], { noRefusals: true });
