import { edit, parity, take } from "../helpers/parity.mjs";
import { CLONED, README, SEED, SETUP } from "../helpers/seed.mjs";
import { c, port, tiny, typo } from "../helpers/steps.mjs";

parity("pull: up to date, fast-forward, and no tracking", ["git pull", "git pull --rebase", "git reset --hard HEAD~1", "git pull", "git switch -c fix", "git pull"], { scenario: CLONED, noRefusals: true });
parity("pull: diverged needs a choice, then merge and rebase", ["git switch -c other", tiny, c("Say tiny"), "git push origin other:main",
  "git switch main", port, c("Port"), "git pull", "git status", "git pull --no-rebase", "git log --oneline -4", "git reset --hard HEAD~1", "git pull --rebase", "git log --oneline -3",
  "git reflog -n 4", "git pull --rebase", "git pull --no-rebase", "git reset --hard HEAD~1", port, "git pull --rebase", "git pull", "git status"],
  { scenario: CLONED, noRefusals: true });
const readme = { type: "push", by: "mira", repo: "lumen-dev/lumen", branch: "main", message: "Say hello", files: { "README.md": README.replace("Lumne", "Lumen, hello") } };
parity("pull: a named branch of upstream, --ff-only, and a conflict", [readme, "git pull upstream main", "git log --oneline -2", "git reset --hard HEAD~1", typo, c("Fix a typo"),
  "git pull --ff-only upstream main", "git pull --no-rebase upstream main", "git status", "cat README.md", "git merge --abort", "git pull --rebase upstream main", "git status",
  "git rebase --abort", "git reflog -n 2", "git pull --rebase upstream main", take("README.md", "theirs"), "git add README.md", "git rebase --continue",
  "git reflog -n 3", "git pull upstream nope"], { scenario: CLONED, noRefusals: true });
parity("pull: other places and forms", [readme, "git switch -c fix", port, c("Port"), "git pull --no-rebase upstream main", "git log --oneline -1", "git pull upstream",
  "git pull origin", "git switch --detach", "git pull", "git switch main", "git pull -r upstream main", "git reflog -n 3"], { scenario: CLONED, noRefusals: true });
parity("pull: no remotes yet", ["git pull", "git pull origin main"], { scenario: SEED, noRefusals: true });
const note = { type: "push", by: "jonas", repo: "you/lumen", branch: "main", message: "Add a port note", files: { "docs/setup.md": SETUP + "The port is 8080.\n" } };
parity("pull: blocked by a changed file, pull origin, and a gone upstream", [note, edit("docs/setup.md", SETUP + "Mine.\n"), "git pull", "git status",
  "git restore docs/setup.md", "git pull origin", "git reflog -n 1", "git switch -c fix", typo, c("Fix a typo"), "git push -u origin fix", "git push origin --delete fix",
  "git pull"], { scenario: CLONED, noRefusals: true });
parity("pull: the branch was deleted on GitHub", ["git switch -c fix", typo, c("Fix a typo"), "git push -u origin fix",
  "git remote add mine https://github.com/you/lumen.git", "git push mine --delete fix", "git pull", "git status"], { scenario: CLONED, noRefusals: true });
parity("pull --rebase: staged changes stop it before the fetch", [typo, "git add README.md", "git pull --rebase", "git status"], { scenario: CLONED, noRefusals: true });
