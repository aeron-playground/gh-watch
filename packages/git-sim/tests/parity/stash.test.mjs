import { parity, edit, rm, take } from "../helpers/parity.mjs";
import { typo, name, tiny, docs, port, guide, c, clash } from "../helpers/steps.mjs";
import { README } from "../helpers/seed.mjs";

parity("stash: save, list, bring back", ["git stash", typo, edit("new.txt", "n\n"), "git stash", "git status -s", "git stash list", "git stash pop", "git status -s", "git stash list",
  "git add README.md", port, 'git stash push -m "half done"', "git stash list", "git stash apply", "git status -s", "git stash drop", "git stash list", "git stash pop", "git stash drop", "git stash apply"]);
parity("stash: two entries and their names", [typo, "git stash", port, "git stash push -m second", "git stash list", "git stash pop stash@{1}", "git stash list", "git status -s", "git stash drop 0",
  "git stash list", "git stash apply stash@{5}", "git stash pop nope"]);
parity("stash: bring it back on another branch, with and without a conflict", ["git switch -c fix", port, c("Change the port"), "git switch main", typo, "git stash", "git switch fix", "git stash pop",
  "git status -s", "git stash", "git switch main", tiny, c("Say tiny"), "git stash pop", "git status", "git status -s", "git stash list", take("README.md", "theirs"), "git add .", "git status -s", "git stash drop"]);
parity("stash: a local change in the same file blocks the pop", [typo, "git stash", name, "git stash pop", "git status -s", "git stash list", "git restore .", "git stash pop"]);
parity("stash: a new staged file, a deleted file, no branch", [edit("new.txt", "n\n"), "git add new.txt", rm("docs/setup.md"), "git stash", "git status -s", "git stash pop", "git status -s",
  "git switch --detach HEAD~1", "git stash", "git stash list", "git stash pop", "git status -s"]);
parity("stash in the middle of a merge and a rebase", [...clash, "git merge fix", "git stash", "git merge --abort", "git switch fix", guide, "git stash", "git rebase main", "git stash pop", "git status -s", "git rebase --abort", "git stash list"]);

parity("stash: its names in other commands, and git log --all", [typo, "git stash", port, "git stash", "git log --oneline --all", "git log --oneline -n 2 stash@{1}", "git diff stash@{0}", "git reflog -n 3",
  "git log --oneline -n 1 stash", "git log --oneline -n 1 refs/stash", "git log --oneline stash@{2}"]);
parity("stash: an apply blocked by a staged change, and by an untracked file", [typo, "git stash", tiny, "git add .", "git stash apply", "git status -s", "git reset --hard", edit("new.txt", "a\n"),
  "git add new.txt", "git stash", edit("new.txt", "b\n"), "git stash pop", "git status -s", "git stash list"]);
parity("stash: a file in conflict stops every form of save", [...clash, "git merge fix", "git stash", "git stash push", 'git stash push -m "x"', "git stash -m x", "git stash pop"]);
parity("stash: a staged new file gone from the folder comes back, a staged change undone in the folder does not", [edit("new.txt", "n\n"), "git add new.txt", rm("new.txt"), "git status -s", "git stash",
  "git stash pop", "git status -s", "git reset --hard", typo, "git add README.md", edit("README.md", README), "git status -s", "git stash", "git stash pop", "git status -s"]);
parity("stash: a file whose deletion is staged but that is back in the folder", [rm("docs/setup.md"), "git add docs/setup.md", edit("docs/setup.md", "mine\n"), "git status -s", "git stash", "git status -s",
  "git stash pop", "git status -s", "git restore --staged docs/setup.md", rm("src/router.js"), "git add src/router.js", edit("src/router.js", "export const routes = [];\n"), "git stash", "git stash pop", "git status -s"]);
