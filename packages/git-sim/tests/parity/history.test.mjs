import { parity, edit, rm, sub } from "../helpers/parity.mjs";
import { typo, docs, guide, c, clash } from "../helpers/steps.mjs";
import * as sim from "../helpers/sim.mjs";

const at = (rev, n = 40) => (w) => sim.resolve(w, rev).slice(0, n);

parity("diff: working folder, staged, against a commit, between commits, one path", [typo, docs, "git diff", "git diff README.md", "git diff src", "git diff -- README.md",
  "git add .", "git diff", "git diff --staged", "git diff --cached", "git diff HEAD", "git diff HEAD~1", "git diff HEAD~2 HEAD", "git diff HEAD~2..HEAD", "git diff HEAD~2 HEAD -- src",
  edit("notes/new.txt", "one\ntwo\n"), rm("src/router.js"), edit("empty.txt", ""), "git diff", "git add -A", "git diff --staged", "git diff nope", "git diff HEAD nope.txt"]);
parity("log: forms and order", ["git log", "git log --oneline", "git log -n 2", "git log -2 --oneline", "git log --oneline HEAD~1", "git log --oneline --all",
  "git log --oneline HEAD~2..HEAD", "git log --max-count=1", "git log nope", "git log --oneline -n 0", typo, c("Fix a typo\n\nThe word was teh."), "git log -n 1", "git log --oneline -n 1"]);
parity("show: a commit, HEAD, a short id", ["git show", "git show HEAD~1", "git show HEAD~2", (w) => "git show " + at("HEAD~1", 7)(w), "git show nope"]);
parity("revisions on the command line", [(w) => "git log --oneline -n 1 " + at("HEAD~1")(w), (w) => "git log --oneline -n 1 " + at("HEAD~1", 4)(w),
  "git log --oneline -n 1 HEAD^", "git log --oneline -n 1 HEAD~1^", "git log --oneline -n 1 @", "git log --oneline -n 1 main~2", "git log --oneline -n 1 refs/heads/main",
  "git log --oneline -n 1 HEAD~9", "git log --oneline -n 1 HEAD^2", "git log --oneline -n 1 abc", "git log --oneline -n 1 @{u}"]);
parity("reflog: after commits and an amend", ["git reflog", typo, c("Fix a typo"), 'git commit --amend -m "Fix the typo"', "git reflog"]);
parity("revisions: wrong turns and the reflog names", [typo, c("Fix a typo"), "git log --oneline -n 1 HEAD@{1}", "git log --oneline -n 1 @{1}", "git log --oneline -n 1 HEAD@{9}",
  "git diff nope -- README.md", "git log -n x", "git log --oneline HEAD~1..", "git log --oneline ..HEAD~1", "git diff HEAD~1..", "git diff --staged HEAD~1", "git log --oneline -n 1 HEAD~1 --",
  edit("main", "a file called main\n"), "git diff main", "git log --oneline main", "git log --oneline main --", "git diff -- main", "git diff docs/", "git diff ./README.md", "git diff .",
  rm("docs/setup.md"), "git diff docs/setup.md", "git diff -- docs/setup.md", "git diff --staged -- nope.txt", "git reflog -n 1", "git log --oneline -n 1 main~0^0~1"]);
parity("show and log: an empty commit and a message with empty lines", ['git commit --allow-empty -m "Nothing changed"', "git show", "git log -n 1",
  typo, c("Fix a typo\n\nFirst part.\n\nSecond part."), "git show", "git show HEAD~1"]);
parity("a detached HEAD that stays on its commit writes no reflog line", ["git reset --hard", "git switch --detach main", "git switch --detach HEAD", "git reset --hard", "git reset HEAD", "git reset --soft HEAD",
  typo, "git stash", "git stash pop", "git reflog", "git switch -", "git restore .", ...clash, "git switch --detach main", guide, "git add docs/setup.md", "git merge fix", "git reflog -n 2"]);
parity("@{n} reads the reflog of the branch HEAD is on, and HEAD's reflog only when detached", ["git switch -c fix", typo, c("Fix"), "git switch main",
  "git log --oneline -n 1 @{1}", "git switch --detach HEAD~1", "git log --oneline -n 1 @{1}", "git log --oneline -n 1 @{0}", "git log --oneline -n 1 @{9}"]);
const two = ["git switch -c fix", typo, c("Fix a typo"), guide, c("Rename the guide"), "git switch main", sub("src/server.js", "8080", "9090"), c("Change the port"), "git switch fix"];
parity("undoing a rebase with reset --hard @{1} is refused, never done on the wrong commit", [...two, "git rebase main", "git reset --hard @{1}", "git status", "git log --oneline -n 3"]);
parity("during a conflict, git diff <commit> compares with the file in the folder, markers and all", [...clash, "git merge fix", "git diff HEAD", "git diff HEAD~1 README.md",
  "git diff --staged", rm("README.md"), "git diff HEAD", "git merge --abort", "git switch -c gone", guide, c("Rename the guide"), "git switch main", rm("docs/setup.md"), "git add -A",
  'git commit -m "Drop the guide"', "git merge gone", "git diff HEAD", "git diff", "git diff --staged", rm("docs/setup.md"), "git diff HEAD"], { noRefusals: true });
