import { parity, edit, rm, sub, take } from "../helpers/parity.mjs";
import { typo, name, tiny, tinyAfterTypo, docs, port, port2, guide, c, clash } from "../helpers/steps.mjs";

// Branch fix has three commits. You are on main.
const three = ["git switch -c fix",
  typo, c("Fix a typo"), // README line 2
  port, c("Change the port"), // server.js
  guide, c("Rename the guide"), // docs/setup.md
  "git switch main"];
// Main also changed README line 2, so the typo commit clashes and the other two pick cleanly.
const mixed = [...three, tiny, c("Say tiny")];

parity("cherry-pick: one commit, then two", [...three, "git cherry-pick fix~2", "git log --oneline", "git log -n 1", "git cherry-pick fix~1 fix", "git log --oneline", "git reflog", "git status",
  "git cherry-pick nope", "git cherry-pick", "git cherry-pick --continue", "git cherry-pick --abort"]);
parity("cherry-pick: a change that is already here stops, and --skip goes on", [...three, "git cherry-pick fix~2", "git cherry-pick fix~2", "git status", "git cherry-pick --skip", "git status",
  "git cherry-pick fix~2 fix~1", "git status", "git cherry-pick --skip", "git log --oneline -n 2", "git status"]);
parity("cherry-pick: a conflict, then --continue; again, then --abort", [...clash, "git cherry-pick fix", "git status", "git status -s", "git cherry-pick --continue", take("README.md", "theirs"),
  "git add .", "git status", "git cherry-pick --continue", "git log -n 1", "git reset --hard HEAD~1", "git cherry-pick fix", "git cherry-pick --abort", "git status", "git log --oneline -n 1",
  "git cherry-pick fix", take("README.md", "both"), "git add .", 'git commit -m "Picked by hand"', "git status"]);
parity("cherry-pick: a merge commit is refused, and a local change blocks", [...three, docs, c("Point to the docs"), "git merge --no-ff fix~2", "git switch -c side HEAD~2",
  "git cherry-pick main", name, "git cherry-pick fix~2", "git restore .", port, "git cherry-pick fix~2", "git status -s"]);
parity("revert: undo a commit, then undo with a conflict", [typo, c("Fix a typo"), "git revert HEAD", "git log --oneline", "git log -n 1", "git reflog", tiny, c("Say tiny"), "git revert HEAD~2",
  "git status", take("README.md", "both"), "git add .", "git revert --continue", "git log -n 1", "git revert HEAD~3", "git revert --abort", "git status", "git revert nope", "git revert --continue"]);

parity("cherry-pick: three commits, the second one clashes", [...mixed, "git cherry-pick fix~1 fix~2 fix", "git status", "git status -s", "git log --oneline -n 2", "git cherry-pick --continue",
  take("README.md", "theirs"), "git add .", "git status", "git cherry-pick --continue", "git log --oneline -n 4", "git reflog -n 5", "git status"]);
parity("cherry-pick: --abort and --skip from the middle of three", [...mixed, "git cherry-pick fix~1 fix~2 fix", "git cherry-pick --abort", "git log --oneline -n 2", "git status", "git reflog -n 3",
  "git cherry-pick fix~1 fix~2 fix", "git cherry-pick --skip", "git log --oneline -n 3", "git status", "git reflog -n 4"]);
parity("cherry-pick: finishing a stopped pick with git commit, when more picks wait", [...mixed, "git cherry-pick fix~2 fix~1 fix", take("README.md", "theirs"), "git add .", "git commit",
  "git status", "git log --oneline -n 2", "git cherry-pick fix", "git cherry-pick --continue", "git status", "git log --oneline -n 4"]);
parity("cherry-pick: wrong turns in the middle", [...clash, "git cherry-pick fix", "git cherry-pick fix", "git merge fix", "git revert HEAD", "git commit -m x", "git commit --amend -m x", "git switch fix",
  "git checkout fix", "git reset --soft HEAD", "git branch -d fix", "git merge --abort", "git merge --continue", "git revert --abort", "git revert --continue", "git cherry-pick --quit", "git status",
  "git reset --hard", "git cherry-pick fix", "git reset", "git status", "git reset --hard", "git cherry-pick fix", "git reset --hard", "git status"]);
parity("cherry-pick: keeping your own side leaves nothing to commit", [...clash, "git cherry-pick fix", take("README.md", "ours"), "git add .", "git status", "git cherry-pick --continue", "git status",
  "git commit", "git commit -m x", "git cherry-pick --skip", "git status", "git log --oneline -n 1"]);
parity("cherry-pick: walking away with checkout, and a new branch", [...clash, "git cherry-pick fix", "git checkout -b other", "git status", "git reset --hard", "git cherry-pick fix",
  take("README.md", "theirs"), "git add .", "git switch main", "git checkout main", "git status", "git reset --hard", "git cherry-pick fix", take("README.md", "theirs"), "git add .", "git checkout", "git status"]);
parity("cherry-pick: odd things to pick", [...three, "git cherry-pick HEAD", "git status", "git cherry-pick --skip", "git cherry-pick HEAD~2", "git status", "git cherry-pick --abort",
  "git cherry-pick main..fix", "git cherry-pick -x fix", "git cherry-pick -n fix", "git cherry-pick --no-edit fix~1", "git log --oneline -n 1", "git cherry-pick fix nope", "git cherry-pick fix fix",
  "git log --oneline -n 3", "git status", "git cherry-pick --skip", "git switch --detach", "git cherry-pick fix~2", "git log --oneline -n 1", "git status", "git cherry-pick --abort extra", "git cherry-pick --continue --abort"]);
parity("cherry-pick: staged changes, changes that travel, a file in the way", [...three, name, "git add .", "git cherry-pick fix~1", "git status -s", "git reset --hard", "git switch fix",
  edit("notes.txt", "from fix\n"), "git add .", 'git commit -m "Add notes"', "git switch main", edit("notes.txt", "mine\n"), "git cherry-pick fix", "git status -s", rm("notes.txt"),
  port2, "git cherry-pick fix~2", "git cherry-pick fix~3", "git status -s", "git cherry-pick fix~3 fix", "git status -s", "git log --oneline -n 2"]);
parity("cherry-pick: a file changed there is gone here, and a file added on both sides", ["git switch -c fix", guide, edit("notes.txt", "from fix\n"), "git add .", 'git commit -m "Guide and notes"',
  "git switch main", rm("docs/setup.md"), edit("notes.txt", "mine\n"), "git add -A", 'git commit -m "Drop the guide"', "git cherry-pick fix", "git status", "git status -s",
  rm("docs/setup.md"), take("notes.txt", "theirs"), "git add -A", "git status", "git cherry-pick --continue", "git log -n 1", "git status -s"]);

parity("revert: two commits at once, and --no-edit", [typo, c("Fix a typo"), port, c("Change the port"), "git revert HEAD HEAD~1", "git log --oneline -n 3", "git log -n 1", "git reflog -n 3", "git status",
  "git revert --no-edit HEAD", "git log --oneline -n 1", "git revert", "git revert --abort", "git revert --skip", "git revert HEAD..HEAD~1", "git revert -n HEAD", "git revert HEAD nope"]);
parity("revert: a merge commit, the first commit, a commit from another branch", ["git switch -c fix", guide, c("Rename the guide"), "git switch main", typo, c("Fix a typo"), "git merge fix", "git revert HEAD",
  "git status", "git revert fix", "git log --oneline -n 1", "git revert HEAD~4", "git status", "git status -s", "git revert --abort", "git status -s", "git revert HEAD~3", "git log --oneline -n 1"]);
parity("revert: three commits, the second one clashes, continue and skip", [typo, c("Fix a typo"), port, c("Change the port"), tinyAfterTypo, c("Say tiny"), "git revert HEAD~1 HEAD~2 HEAD", "git status",
  "git log --oneline -n 2", "git revert --continue", "git revert --skip", "git log --oneline -n 3", "git status", "git reset --hard HEAD~2", "git revert HEAD~1 HEAD~2 HEAD", take("README.md", "ours"),
  "git add .", "git status", "git revert --continue", "git status", "git revert --skip", "git log --oneline -n 3", "git status"]);
parity("revert: wrong turns in the middle", [typo, c("Fix a typo"), tinyAfterTypo, c("Say tiny"), "git revert HEAD~1", "git revert HEAD", "git cherry-pick HEAD", "git merge HEAD~1", "git commit -m x",
  "git commit --amend -m x", "git switch -c other", "git checkout -b other", "git status", "git checkout main", "git reset --hard", "git revert HEAD~1", "git reset --soft HEAD", "git cherry-pick --abort",
  "git cherry-pick --continue", "git merge --abort", "git revert --quit", "git status", "git reset --hard", "git revert HEAD~1", take("README.md", "both"), "git add .", 'git commit -m "Undone by hand"', "git status",
  "git log -n 1"]);
parity("revert: local changes, staged and not", [typo, c("Fix a typo"), port, c("Change the port"), name, "git revert HEAD~1", "git status -s", "git revert HEAD", "git status -s", "git log --oneline -n 1",
  "git add .", "git revert HEAD~1", "git status -s", "git reset --hard", "git switch --detach", "git revert HEAD", "git log --oneline -n 1", "git status"]);
parity("revert: the very first commit", ["git revert HEAD~2", "git status -s", "git log -n 1", "git log --oneline -n 2"]);
parity("cherry-pick: what --abort and --skip leave in the reflog", [...clash, "git cherry-pick fix", "git cherry-pick --abort", "git reflog -n 2",
  "git cherry-pick fix", "git cherry-pick --skip", "git reflog -n 2"]);
parity("cherry-pick: a soft reset forgets a resolved pick", [...clash, "git cherry-pick fix", take("README.md", "theirs"), "git add .", "git reset --soft HEAD", "git status"]);
parity("revert: finish with git commit, then --continue with nothing left", [typo, c("Fix a typo"), tinyAfterTypo, c("Say tiny"), "git revert HEAD~1", take("README.md", "both"), "git add .",
  "git commit", "git reflog -n 1", "git log -n 1", "git revert HEAD~2", take("README.md", "ours"), "git add .", "git revert --continue", "git reflog -n 1", "git status"]);
parity("cherry-pick: --skip refuses to throw away a newer change", [...clash, "git cherry-pick fix", take("README.md", "theirs"), "git add .", edit("README.md", "changed again\n"),
  "git cherry-pick --skip", "git status -s"]);
parity("cherry-pick: a commit named twice, and --abort after HEAD moved", [...three, "git cherry-pick fix fix", "git log --oneline -n 2", "git reset --hard HEAD~1", tiny, c("Say tiny"),
  "git cherry-pick fix~2 fix~1", take("README.md", "theirs"), "git add .", "git cherry-pick fix~1", 'git commit -m "by hand"', "git cherry-pick --abort", "git reflog -n 2", "git status"]);
parity("cherry-pick: the first of two is blocked by a change", [...three, name, "git cherry-pick fix~2 fix~1", "git status", "git restore .", "git cherry-pick --continue",
  "git log --oneline -n 2", "git status"]);
parity("a stop on a file deleted here, then --abort and --skip", [guide, c("Say set up"), rm("docs/setup.md"), c("Drop the guide"), "git revert HEAD~1", "git status -s", "git revert --abort", "git status -s",
  "git revert HEAD~1", "git revert --skip", "git status -s", "git switch -c side HEAD~2", guide, c("Set up on the side"), "git switch main", "git cherry-pick side", "git cherry-pick --abort", "git status -s"]);
parity("several commits are not picked while files are in conflict, since git would keep a run waiting", [...clash, "git switch -c side", port, c("Port"), guide, c("Guide"),
  "git switch main", "git merge fix", "git cherry-pick side~1 side", "git merge --abort", "git status"]);
parity("several commits are not reverted while a stash left a conflict", [typo, "git stash", tiny, c("Say tiny"), "git stash pop", "git revert HEAD HEAD~1", "git status",
  "git reset --hard", "git status"]);
parity("a pick run that waits on a conflict refuses a new run first", [...clash, "git switch -c side", port, c("Port"), "git switch main", "git cherry-pick fix side",
  "git cherry-pick side fix", "git revert side fix", "git cherry-pick --abort", "git status"], { noRefusals: true });
// A failed start of a run of reverts still leaves the run open in git, next to the stopped pick.
parity("skip puts a stopped pick away even when the open run is the other kind", ["git switch -c fix", typo, c("Fix a typo"), port, c("Change the port"), "git switch main",
  tiny, c("Say tiny"), "git cherry-pick fix~1", take("README.md", "ours"), "git add README.md", edit("new.txt", "n\n"), "git add new.txt", "git revert HEAD HEAD~1",
  "git cherry-pick --skip", "git status"], { noRefusals: true });
