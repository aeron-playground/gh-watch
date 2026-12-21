import { parity } from "../helpers/parity.mjs";
import { CLONED, SEED } from "../helpers/seed.mjs";
import { c, port, tinyAfterTypo, typo } from "../helpers/steps.mjs";

parity("push: -u, again, nothing to send, and delete", ["git switch -c fix", typo, c("Fix a typo"), "git push", "git push -u origin fix", "git status", port, c("Port"),
  "git push", "git push", "git branch -vv", "git push origin --delete fix", "git branch -a"], { scenario: CLONED, noRefusals: true });
parity("push: refused, then forced with a lease, then a lease that is stale", ["git switch -c fix", typo, c("Fix a typo"), "git push -u origin fix",
  "git commit --amend -m 'Fix the typo'", "git push", "git push --force-with-lease", "git remote add mine https://github.com/you/lumen.git", tinyAfterTypo, c("Say tiny"),
  "git push mine fix", "git commit --amend -m 'Say tiny here'", "git push --force-with-lease", "git push --force", "git log --oneline -2 origin/fix"], { scenario: CLONED, noRefusals: true });
parity("push: other forms", ["git switch -c fix", typo, c("Fix a typo"), "git push origin", "git push origin fix:other", "git branch -a", "git push origin :other",
  "git push -d origin fix", "git push origin nope", "git push nope fix", "git switch main", "git push origin main", "git branch -d fix", "git push -u origin HEAD"],
  { scenario: CLONED, noRefusals: true });
parity("push: HEAD, a lease with no label, a detached HEAD, and an upstream with another name", ["git switch -c fix", typo, c("Fix a typo"),
  "git push -u", "git push origin HEAD", "git push origin HEAD:other", "git push origin HEAD~1:old", "git remote add mine https://github.com/you/lumen.git",
  port, c("Port"), "git push --force-with-lease mine fix:other", "git push mine main", "git branch -a", "git switch --detach", "git push", "git push origin HEAD:refs/heads/det", "git switch -c two upstream/main",
  "git push", "git push origin", "git push origin two"], { scenario: CLONED, noRefusals: true });
parity("push: no remotes yet", ["git push", "git push origin", "git push -u origin main"], { scenario: SEED, noRefusals: true });
parity("push: branch -d of a branch merged to its upstream but not to HEAD", ["git switch -c fix", typo, c("Fix a typo"), "git push -u origin fix", "git switch main",
  "git branch -d fix", "git branch -a"], { scenario: CLONED, noRefusals: true });
