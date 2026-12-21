import { parity } from "../helpers/parity.mjs";
import { GITHUB, SETUP } from "../helpers/seed.mjs";
import { name, typo } from "../helpers/steps.mjs";

// Lesson 1's own path (design section 9): fork, clone, fix, pull request, review, rebase on the team's work, merge, clean up.
parity("lesson 1: from a fork to a merged pull request", [
  "gh repo fork lumen-dev/lumen", "git clone https://github.com/you/lumen.git", "cd lumen", "git remote add upstream https://github.com/lumen-dev/lumen.git",
  "git switch -c fix-typo", typo, "git status", "git diff", "git add README.md", 'git commit -m "Fix a typo in the README"', "git push -u origin fix-typo",
  "gh pr create --fill", { type: "review", pr: 1, by: "mira", state: "changes", text: "Thanks! The title has a typo too. Please fix it." },
  name, 'git commit -am "Fix the second typo"', "git push",
  { type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: "Add a port note", files: { "docs/setup.md": SETUP + "The port is 8080.\n" } },
  { type: "push", by: "mira", repo: "lumen-dev/lumen", branch: "main", message: "Start the release notes", files: { "notes.md": "Release notes\n" } },
  "git fetch upstream", "git rebase upstream/main", "git push", "git push --force-with-lease",
  { type: "merge-pr", pr: 1, by: "mira", how: "merge" }, "git switch main", "git pull upstream main", "git push origin main", "git branch -d fix-typo",
  "git log --oneline -6", "git status"], { scenario: GITHUB, noRefusals: true });
