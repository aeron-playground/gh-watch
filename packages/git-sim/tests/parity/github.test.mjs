import { parity } from "../helpers/parity.mjs";
import { CLONED, SETUP } from "../helpers/seed.mjs";
import { c, port, typo } from "../helpers/steps.mjs";

const note = { type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "Add a port note", files: { "docs/setup.md": SETUP + "The port is 8080.\n" } };
parity("github: a teammate pushes, you fetch and rebase, the lease push lands", [
  "git switch -c fix", typo, c("Fix a typo"), "git push -u origin fix", "gh pr create --fill", note,
  "git fetch upstream", "git rebase upstream/main", "git push", "git push --force-with-lease", "gh pr view"], { scenario: CLONED, noRefusals: true });
for (const how of ["merge", "squash", "rebase"]) parity(`github: the maintainer merges with ${how}, you pull and clean up`, [
  "git switch -c fix", typo, c("Fix a typo"), port, c("Change the port"), "git push -u origin fix", "gh pr create --fill",
  { type: "merge-pr", pr: 1, by: "mira", how }, "git switch main", "git pull upstream main", "git push origin main", "git branch -d fix", "git log --oneline -4"],
  { scenario: CLONED, noRefusals: true });
parity("github: gh pr merge from the laptop, after the base moved on", ["git switch -c fix", port, c("Change the port"), "git push -u origin fix", "gh pr create --fill",
  note, "gh pr merge 1 --merge", "git pull upstream main", "git log --oneline -4"], { scenario: CLONED, noRefusals: true });
parity("github: gh repo sync brings the fork up to date", [{ type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "Note", files: { "notes.md": "n\n" } },
  "gh repo sync you/lumen", "git fetch", "git log --oneline -2 origin/main"], { scenario: CLONED, noRefusals: true });
parity("github: gh repo sync of a fork that went its own way", [typo, c("Fix a typo"), "git push origin main", note, "gh repo sync you/lumen",
  "gh repo sync you/lumen --force", "git fetch", "git status", "git log --oneline -2 origin/main"], { scenario: CLONED, noRefusals: true });
