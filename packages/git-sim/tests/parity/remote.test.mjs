import { parity } from "../helpers/parity.mjs";
import { CLONED } from "../helpers/seed.mjs";
import { c, port, tiny, typo } from "../helpers/steps.mjs";

parity("remote: list, add, rename and remove", ["git remote", "git remote -v", "git remote add mine https://github.com/you/lumen.git", "git remote add origin https://github.com/x/y.git",
  "git remote rename mine copy", "git remote -v", "git remote remove copy", "git remote remove nope", "git remote rename nope x", "git remote rename origin upstream",
  "git remote add 'my fork' https://github.com/you/lumen.git", "git branch -a", "git branch -av", "git branch -r", "git remote rm upstream", "git remote"], { scenario: CLONED, noRefusals: true });
parity("remote: status and branch -vv count ahead, behind and diverged", ["git status", "git status -sb", port, c("Change the port"), "git status", "git status -sb",
  "git branch -vv", "git reset --hard HEAD~2", "git status", "git branch -vv", "git log --oneline --all -5", "git reflog -3", tiny, c("Say tiny"), "git status",
  "git status -sb", "git branch -vv", "git switch -c y", "git switch main", "git checkout main", "git commit -m nothing",
  "git cherry-pick HEAD", "git cherry-pick --skip", port, "git stash", "git stash pop"], { scenario: CLONED, noRefusals: true });
parity("remote: switch makes a branch from a remote label, and @{u} names it", ["git switch -c x", "git branch -D main", "git switch main", "git checkout main",
  "git switch --track upstream/main", "git status", "git switch x", "git branch -D main", "git branch -u upstream/main", "git log --oneline -1 @{u}", "git status",
  "git branch --unset-upstream", "git status", "git log -1 @{u}", "git branch --unset-upstream", "git remote remove upstream", "git checkout main", "git branch -vv",
  "git log --oneline -1 origin", "git log --oneline -1 main@{u}", "git branch -a", "git switch -c fix origin/main", "git checkout -b fix2 origin/main",
  "git branch fix3 origin/main", "git branch -vv", "git switch main"], { scenario: CLONED, noRefusals: true });
parity("remote: renaming origin moves its labels, and removing upstream drops them", ["git remote rename origin fork", "git branch -a", "git status", "git branch -vv",
  "git branch -u upstream/main", "git remote remove upstream", "git status", "git branch -a", "git log --oneline --all"], { scenario: CLONED, noRefusals: true });
parity("remote: branch -d and -u with an upstream", ["git switch -c fix", port, c("Change the port"), "git branch -u origin/main", "git switch main", "git merge fix",
  "git branch -d fix", "git branch -D fix", "git switch -c x", "git branch -d main", "git branch -u origin/main nope", "git branch -u nope/main x",
  "git branch --unset-upstream x", "git switch --detach", "git branch -u origin/main"], { scenario: CLONED, noRefusals: true });
parity("remote: switch - and checkout - never make a branch from a remote's copy", ["git switch -c fix", "git push -u origin fix", "git switch main",
  "git branch -D fix", "git switch -", "git checkout -", "git branch -a"], { scenario: CLONED, noRefusals: true });
parity("remote: a name that works only on remote labels is a guess", ["git reset --hard HEAD~2", "git checkout HEAD~1", "git switch HEAD~1", "git checkout main~1",
  "git switch HEAD~5", "git remote remove upstream", "git checkout HEAD~1", "git switch HEAD~1", "git branch -a"],
  { scenario: CLONED, noRefusals: true });
parity("remote: branch -d -r deletes a remote label", ["git switch -c fix", typo, c("Fix a typo"), "git push -u origin fix", "git switch main",
  "git branch -d -r origin/fix", "git branch -a", "git branch -vv", "git branch -d -r origin/nope"], { scenario: CLONED, noRefusals: true });
