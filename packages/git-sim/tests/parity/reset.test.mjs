import { parity, edit, rm } from "../helpers/parity.mjs";
import { typo, docs, name, c } from "../helpers/steps.mjs";
import * as sim from "../helpers/sim.mjs";

const resolve = (w, rev) => sim.resolve(w, rev);
const keep = {};
parity("reset: soft, mixed, hard", [typo, c("One"), docs, c("Two"), "git reset --soft HEAD~1", "git status -s", "git reset HEAD~1", "git status -s", "git reset --hard", "git status",
  "git reflog", "git reset --hard HEAD~1", "git reset --hard nope", "git reset --soft", "git reset --mixed HEAD", "git reset --soft --hard"]);
parity("reset: unstage paths", [typo, edit("new.txt", "n\n"), "git add .", "git reset README.md", "git status -s", "git reset -- new.txt", "git status -s", "git add .", "git reset",
  "git status -s", "git reset HEAD~1 -- README.md", "git status -s", "git reset nope.txt", "git reset --hard README.md"]);
parity("reset --hard keeps untracked files, and an id brings a commit back", [edit("keep.txt", "k\n"), typo, c("One"),
  (w) => { keep.id = resolve(w, "HEAD"); return "git reset --hard HEAD~1"; }, "git status -s", "git log --oneline -n 1", () => "git reset --hard " + keep.id.slice(0, 7), "git log --oneline -n 2", "git reflog"]);
parity("reset on no branch moves HEAD only", ["git switch --detach HEAD~1", "git reset --hard HEAD~1", "git status", "git branch"]);
parity("reset: staged new and deleted files, a folder, a file in the way", [edit("notes/a.txt", "a\n"), rm("docs/setup.md"), name, "git add -A", "git reset", "git status -s",
  "git add -A", "git reset --hard", "git status -s", edit("notes/a.txt", "a\n"), "git add .", 'git commit -m "Add notes"', "git reset --hard HEAD~1", "git status -s",
  edit("notes", "a file where a folder will be\n"), "git reset --hard HEAD@{1}", "git status -s", rm("notes/a.txt"), rm("README.md"), edit("src/extra.js", "x\n"), "git reset --hard", "git status -s", "git reset nope -- README.md"]);
parity("reset: odd forms", [typo, "git add .", "git reset --soft HEAD~1", "git status -s", "git reset --hard HEAD@{1}", "git reset src", "git reset HEAD~1 src docs", "git status -s", "git reset --hard",
  "git reset --soft HEAD~1 README.md", "git reset -q", "git reset --hard HEAD~1 HEAD", "git reset HEAD~1..HEAD", "git reset --keep", "git reset main", "git reset --hard main~1", "git reflog -n 3",
  "git reset --hard HEAD@{1}", "git reset --mixed -- README.md", "git reset --soft -- README.md", "git reset -- nope.txt", "git reset HEAD -- docs/", "git reset .", edit("main", "m\n"), "git reset main"]);
parity("reset --hard leaves alone a file that only the old HEAD had", [rm("docs/setup.md"), "git add docs/setup.md", edit("docs/setup.md", "mine\n"), "git status -s", "git reset --hard HEAD~1", "git status -s",
  "git reset --hard HEAD@{1}", "git status -s"]);
