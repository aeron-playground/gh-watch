import { parity, stateOnly } from "../helpers/parity.mjs";
import { CLONED, SEED, SETUP } from "../helpers/seed.mjs";
import { c, tiny, typo } from "../helpers/steps.mjs";

const note = { type: "push", by: "jonas", repo: "you/lumen", branch: "main", message: "Add a port note", files: { "docs/setup.md": SETUP + "The port is 8080.\n" } };
parity("fetch: what a teammate pushed, a forced move, and a pruned branch", [note, "git status", "git fetch", "git status", "git log --oneline -2 origin/main",
  "git remote add mine https://github.com/you/lumen.git", "git switch -c fix", typo, c("Fix a typo"), "git push origin fix", "git fetch mine", "git commit --amend -m 'Fix it'",
  "git push -f origin fix", "git fetch mine", "git push origin --delete fix", "git fetch --prune mine", "git branch -a", "git fetch --all", "git fetch upstream"], { scenario: CLONED, noRefusals: true });
parity("fetch: a push that needs a fetch first", [note, "git switch -c x", tiny, c("Say tiny"), "git push origin x:main", "git fetch", "git push origin x:main"], { scenario: CLONED, noRefusals: true });
parity("fetch: unknown remote and a typo in the address", ["git fetch nope", "git remote add typo https://github.com/lumen-dev/lumne.git", stateOnly("git fetch typo"), "git remote -v"], { scenario: CLONED, noRefusals: true });
parity("fetch: one branch, and a long branch name", [note, "git fetch origin main", "git status", "git remote add mine https://github.com/you/lumen.git", "git switch -c fix", typo,
  c("Fix a typo"), "git push origin fix:fix-the-readme-typo-now", "git push origin fix", "git fetch mine main", "git branch -a", "git fetch mine", "git fetch origin nope"], { scenario: CLONED, noRefusals: true });
parity("fetch: no remotes yet", ["git fetch", "git fetch origin"], { scenario: SEED, noRefusals: true });
parity("fetch: an upstream that is gone after a prune", ["git switch -c fix", typo, c("Fix a typo"), "git push -u origin fix", "git push origin --delete fix",
  "git status", "git fetch --prune", "git status", "git branch -vv", "git status -sb", "git log --oneline -1 @{u}", "git branch -d fix", "git switch main",
  "git branch -d fix"], { scenario: CLONED, noRefusals: true });
parity("fetch --all: a broken remote fails alone, and with one remote there is no Fetching line", [
  { type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "Team", files: { "team.txt": "t\n" } },
  "git remote add typo https://github.com/lumen-dev/lumne.git", stateOnly("git fetch --all"), "git branch -a", "git remote remove typo", "git remote remove upstream",
  { type: "push", by: "jonas", repo: "you/lumen", branch: "main", message: "Team again", files: { "team.txt": "t2\n" } }, "git fetch --all", "git branch -a"],
  { scenario: CLONED, noRefusals: true });
