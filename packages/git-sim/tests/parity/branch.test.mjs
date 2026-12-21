import { parity, edit, rm } from "../helpers/parity.mjs";
import { typo, name, port, tiny, c } from "../helpers/steps.mjs";
import * as sim from "../helpers/sim.mjs";

const resolve = (w, rev) => sim.resolve(w, rev);

parity("branch: list, make, rename, delete", ["git branch", "git branch fix", "git branch -v", "git branch old HEAD~1", "git branch", "git branch -m old older", "git branch -vv",
  "git branch -d older", "git branch -d older", "git branch -f fix HEAD~2", "git branch -a", "git branch -r", "git branch fix", "git branch 'bad name'", "git branch -d main",
  "git branch -d nope", "git branch -m nope other", "git branch fix/typo", "git branch HEAD", "git branch new nope", "git branch -m main", "git branch -D fix", "git branch"]);
parity("switch: make a branch, commit there, come back", ["git switch -c fix", typo, "git add .", 'git commit -m "Fix a typo"', "git switch main", "git status", "git switch -", "git switch -",
  "git branch -d fix", "git switch fix", "git switch -c main", "git switch", "git switch -c", "git switch nope", "git switch -c topic HEAD~1", "git branch", "git reflog",
  "git switch main", "git branch -D fix", "git branch -D topic", "git branch"]);
parity("switch: changes travel along, or block the switch", ["git switch -c fix", typo, c("Fix a typo"), "git switch main", port, "git switch fix", "git status -s",
  "git switch main", name, "git switch fix", "git status -s", "git add README.md", "git switch fix", "git restore --staged README.md", "git restore README.md",
  edit("notes.txt", "n\n"), "git switch fix", "git status -s"]);
parity("switch: an untracked file blocks when the other branch has that file", ["git switch -c fix", edit("notes.txt", "from fix\n"), "git add .", 'git commit -m "Add notes"',
  "git switch main", edit("notes.txt", "mine\n"), "git switch fix", "git status -s", rm("notes.txt"), rm("docs/setup.md"), "git switch fix", "git status -s"]);
parity("no branch: get there, commit, leave", ["git switch HEAD~1", "git switch --detach HEAD~1", "git status", "git branch", typo, c("On no branch"), "git status", "git log --oneline -n 2",
  "git switch main", "git checkout HEAD~2", "git status", "git checkout main", "git checkout -b late", "git checkout -", "git checkout -", "git reflog"]);
parity("checkout: restore a file", [typo, "git checkout -- README.md", "git status -s", typo, "git checkout README.md", "git status -s", "git checkout nope", "git checkout -b", "git checkout -b main"]);
parity("names that collide: a branch called like a file, a folder or a short id", ["git branch README.md", "git checkout README.md", "git status", "git checkout main", "git branch src",
  "git diff src", "git log --oneline -n 1 src", "git switch README.md", "git switch main", "git branch fix", "git branch fix/typo",
  (w) => "git branch " + resolve(w, "HEAD~1").slice(0, 7), (w) => "git log --oneline -n 1 " + resolve(w, "HEAD~1").slice(0, 7), "git branch"]);
parity("branch and switch: more wrong turns", ["git switch main", "git switch --detach main", "git status", "git branch", "git branch -v", "git switch -", "git switch -", "git checkout -",
  "git status", "git switch main", "git branch -m main trunk", "git reflog -n 2", "git status", "git branch -f trunk HEAD~1", "git branch -m trunk main",
  "git switch -c bad..name", "git switch -c .hidden", "git switch -c -x", "git switch -c end.", "git switch -c a.lock", "git switch -c a//b", "git switch -c @", "git branch -d", "git branch -m",
  "git branch a b c", "git switch -c new nope", typo, "git switch -c dirty", "git switch --detach", "git switch main", "git branch -d dirty new", "git branch -D dirty", "git checkout HEAD~1 -- README.md",
  "git status -s", "git checkout HEAD -- .", "git status -s", "git checkout README.md", "git checkout .", "git switch -d HEAD~1", "git branch topic", "git switch main", "git branch"]);
parity("leaving many commits behind", ["git switch --detach", typo, c("One"), name, c("Two"), port, c("Three"), 'git commit --allow-empty -m "Four"', 'git commit --allow-empty -m "Five"',
  "git switch main", "git switch --detach HEAD~1", 'git commit --allow-empty -m "Kept"', "git branch keep", "git switch main", "git switch -", "git checkout -", "git checkout -"]);
parity("branches whose names sit inside each other, and files in the way", ["git branch fix/typo", "git branch fix", "git switch -c fix", "git branch -m main fix", "git branch -d fix/typo",
  "git switch -c notes", edit("notes/a.txt", "a\n"), "git add .", 'git commit -m "Add a notes folder"', "git switch main", edit("notes", "a file called notes\n"), "git switch notes", "git status -s",
  rm("notes"), edit("notes/a.txt", "a\n"), "git switch notes", rm("notes/a.txt"), edit("notes/b.txt", "b\n"), "git switch notes", "git status -s", "git switch main", "git status -s",
  "git add .", "git switch -c other", 'git commit -m "Add b"', "git switch notes", "git switch other", edit("notes/a.txt", "same\n"), "git switch notes"]);
parity("switch: two kinds of files in the way at once, a folder where a file should go, six commits left behind", ["git switch -c fix", typo, edit("notes", "a file\n"), "git add .",
  'git commit -m "Fix and add notes"', "git switch main", name, edit("notes/x.txt", "x\n"), "git switch fix", rm("notes/x.txt"), edit("notes", "mine\n"), "git switch fix",
  "git restore README.md", rm("notes"), "git switch --detach", 'git commit --allow-empty -m "1"', 'git commit --allow-empty -m "2"', 'git commit --allow-empty -m "3"',
  'git commit --allow-empty -m "4"', 'git commit --allow-empty -m "5"', 'git commit --allow-empty -m "6"', "git switch fix", "git branch -v", "git switch -c topic main", "git branch -d fix",
  "git switch --detach fix", "git branch -d topic", "git branch -d main", "git switch main", "git branch -m fix main", "git branch -m fix fix", "git branch -m topic TOPIC", "git branch"]);
parity("checkout: files from a commit, and a dash with nowhere to go back to", ["git checkout -", "git switch -", typo, "git checkout HEAD~1 README.md", "git status -s",
  "git checkout HEAD~2 src", "git status -s", "git checkout nope -- README.md", "git checkout HEAD -- nope.txt", "git checkout -b new nope", "git checkout", "git switch --detach",
  "git status", "git branch", "git switch main", "git reflog -n 3", rm("src/router.js"), "git checkout HEAD~2 -- src", "git status -s", "git checkout HEAD src docs", "git status -s",
  "git checkout --detach HEAD~1", "git checkout -", "git reflog -n 4", "git branch --show-current", "git branch -l", "git branch --list -v"]);
parity("switch and checkout: when git lists your changed files", [port, "git switch -c a", "git switch -c b main", "git switch -c b2 a", "git checkout -b d", "git checkout -b e main", "git checkout -b e2 HEAD",
  "git switch --detach", "git checkout --detach", "git switch --detach main", "git checkout --detach main", "git checkout", "git switch main", "git switch main", "git checkout main",
  "git switch -c f HEAD~0", "git checkout -b g @", "git switch --detach HEAD", "git checkout HEAD", "git checkout --detach HEAD"]);
parity("an untracked file that only HEAD has blocks a move to a commit without it", [edit("new.txt", "n\n"), "git add new.txt", 'git commit -m "Add new"', rm("new.txt"), "git add -A",
  'git commit -m "Drop new"', edit("new.txt", "mine\n"), "git reset --soft HEAD~1", "git status", "git switch --detach HEAD~2", "git checkout HEAD~2", "git switch -c side HEAD~2",
  rm("new.txt"), "git switch --detach HEAD~2", "git status"], { noRefusals: true });
parity("a move that would overwrite one untracked file and remove another names both", ["git switch -c side", edit("other.txt", "o\n"), "git add other.txt", 'git commit -m "Add other"',
  "git switch main", edit("new.txt", "n\n"), "git add new.txt", 'git commit -m "Add new"', rm("new.txt"), "git add -A", 'git commit -m "Drop new"', edit("new.txt", "mine\n"),
  "git reset --soft HEAD~1", edit("other.txt", "mine\n"), "git switch side", "git checkout side"], { noRefusals: true });
// Once a branch is checked out in the middle of a rebase, git lets the rebased branch be renamed.
const stopped = ["git switch -c fix", typo, c("Fix a typo"), "git switch main", tiny, c("Say tiny"), "git switch fix", "git rebase main", "git reset --hard"];
parity("the branch being rebased can be renamed once a branch is checked out, and abort brings it back", [...stopped, "git branch -m fix renamed",
  "git checkout fix", "git branch -m renamed", "git status", "git rebase --abort", "git status", "git branch",
  "git rebase main", "git reset --hard", "git checkout main", "git branch -m fix other", "git rebase --abort", "git branch"], { noRefusals: true });
