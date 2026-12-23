import { parity, edit, rm, sub, take } from "../helpers/parity.mjs";
import { typo, name, port, guide, tiny, tinyAfterTypo, c, clash } from "../helpers/steps.mjs";
import * as sim from "../helpers/sim.mjs";

const resolve = (w, rev) => sim.resolve(w, rev);

parity("merge: fast-forward, up to date, --no-ff, --ff-only", ["git switch -c fix", typo, c("Fix a typo"), "git switch main", "git merge fix", "git merge fix", "git reflog",
  "git reset --hard HEAD~1", "git merge --no-ff fix", "git log --oneline", "git show", "git reset --hard HEAD~1", port, c("Change the port"), "git merge --ff-only fix",
  "git merge fix", "git log --oneline", "git log -n 1", "git status", "git merge nope", "git merge", "git merge --no-edit fix"]);
parity("merge: on another branch the message says into", ["git switch -c fix", typo, c("Fix a typo"), "git switch -c other main", port, c("Change the port"), "git merge fix", "git log --oneline -n 1",
  (w) => "git merge " + resolve(w, "main").slice(0, 7), "git switch --detach other", guide, c("Rename the guide"), "git merge --no-ff fix", "git log -n 1"]);
parity("merge: a conflict, fixed by hand, finished with commit", [...clash, "git merge fix", "git status", "git status -s", 'git commit -m "Too early"', "git add README.md", "git status -s",
  "git reset --hard", "git merge fix", take("README.md", "theirs"), "git status", "git add README.md", "git status", "git commit", "git log --oneline", "git reflog", "git show", "git status"]);
parity("merge: --abort and --continue", [...clash, "git merge --abort", "git merge --continue", "git merge fix", "git merge --abort", "git status", "git merge fix", "git merge --continue",
  take("README.md", "both"), "git add .", "git merge --continue", "git status", "git log --oneline -n 1"]);
parity("merge: local changes travel along or block", ["git switch -c fix", typo, c("Fix a typo"), "git switch main", port, "git merge fix", "git status -s", "git reset --hard HEAD~1",
  name, "git merge fix", "git add README.md", "git merge fix", "git reset --hard", guide, c("Rename the guide"), port, "git merge fix", "git status -s", "git reset --hard HEAD~1", port, "git add .", "git merge fix", "git status -s"]);
parity("merge: new files on both sides, and a file deleted on one side", ["git switch -c fix", edit("notes.txt", "from fix\n"), rm("docs/setup.md"), "git add -A", 'git commit -m "Notes and no setup"',
  "git switch main", edit("notes.txt", "from main\n"), sub("docs/setup.md", "Install Node first.", "Install Node 26 first."), "git add -A", 'git commit -m "Other notes"', "git merge fix",
  "git status", "git status -s", take("notes.txt", "ours"), "git add notes.txt", "git add docs/setup.md", "git status -s", "git commit", "git log --oneline -n 1"]);
parity("merge --squash", ["git switch -c fix", typo, c("Fix a typo"), guide, c("Rename the guide"), "git switch main", "git merge --squash fix", "git status", 'git commit -m "Squashed fix"',
  "git log --oneline", "git branch -d fix", "git branch -D fix"]);
parity("in the middle of a merge: wrong turns", [...clash, "git merge fix", "git commit -m x", "git commit -am x2", "git reset --hard HEAD~1", "git merge fix", "git switch fix", "git switch -c other",
  "git merge fix", "git reset --soft HEAD", "git branch -d fix", "git checkout -- README.md", "git status", "git reset --hard", "git status"]);
parity("merge: no branch, a commit id, a custom message, yourself", ["git switch -c fix", typo, c("Fix a typo"), "git switch main", port, c("Change the port"), "git switch --detach",
  "git merge fix", "git log --oneline -n 1", "git switch main", (w) => "git merge " + resolve(w, "fix").slice(0, 7), "git log --oneline -n 1", "git reset --hard HEAD~1",
  'git merge -m "Bring in the fix" fix', "git log -n 1", "git merge HEAD", "git merge main", "git merge fix~1", "git reset --hard HEAD~1", "git merge fix~0", "git log --oneline -n 1",
  "git reset --hard HEAD~1", "git merge --ff-only fix", "git merge --squash fix", "git status", "git merge fix", "git reset --hard", "git merge --squash --no-ff fix"]);
parity("merge: files in the way of a real merge", ["git switch -c fix", typo, edit("notes.txt", "from fix\n"), "git add .", 'git commit -m "Fix and notes"', "git switch main", port,
  c("Change the port"), name, "git merge fix", "git status -s", "git restore README.md", edit("notes.txt", "mine\n"), "git merge fix", "git status -s", rm("notes.txt"),
  edit("other.txt", "o\n"), "git merge fix", "git status -s", "git log --oneline -n 1"]);
parity("merge: what a merge in progress allows", [...clash, "git merge fix", "git commit --amend -m x", "git checkout fix", "git checkout -b other", "git reset", "git status",
  "git merge fix", "git reset --hard", "git merge fix", take("README.md", "ours"), "git add .", "git merge fix", "git status", "git commit --no-edit", "git log -n 1", "git reset --hard HEAD~1",
  "git merge fix", port, "git merge --abort", "git status -s", "git merge fix", take("README.md", "both"), "git add .", edit("extra.txt", "e\n"), "git add .", "git merge --abort", "git status -s"]);
parity("merge: deleted by us, files only one side touched, two files in conflict", ["git switch -c fix", sub("docs/setup.md", "Setup", "Set up"), rm("src/router.js"), edit("new.txt", "new\n"),
  typo, sub("src/server.js", "8080", "9090"), "git add -A", 'git commit -m "Many things"', "git switch main", rm("docs/setup.md"), sub("src/server.js", "8080", "7070"),
  sub("README.md", "teh small", "a tiny"), edit("same.txt", "same\n"), "git add -A", 'git commit -m "Other things"', "git switch fix", edit("same.txt", "same\n"), "git add .",
  'git commit -m "Same file"', "git switch main", "git merge fix", "git status", "git status -s", take("README.md", "theirs"), take("src/server.js", "theirs"), "git add README.md src",
  "git status", "git add docs", "git status", "git merge --continue", "git log --oneline -n 1", "git status -s"]);
parity("merge --squash that is not a fast-forward, and one with a conflict", ["git switch -c fix", typo, c("Fix a typo"), "git switch main", port, c("Change the port"),
  "git merge --squash fix", "git status", 'git commit -m "Squash"', "git log --oneline -n 2", "git reset --hard HEAD~1", sub("README.md", "teh small", "a tiny"), c("Say tiny"),
  "git merge --squash fix", "git status", "git merge --abort", take("README.md", "theirs"), "git add .", "git status", 'git commit -m "Squash two"', "git log --oneline -n 1"]);
const big = Array.from({ length: 300 }, (_, i) => `row ${i}\n`).join("");
parity("merge: how the message names what was merged", ["git switch -c fix", typo, c("Fix a typo"), guide, c("Rename the guide"), "git switch main", port, c("Change the port"),
  "git merge fix~1", "git log --oneline -n 1", "git reflog -n 1", "git reset --hard HEAD~1", "git merge fix^", "git log --oneline -n 1", "git reset --hard HEAD~1",
  "git merge refs/heads/fix", "git log --oneline -n 1", "git reset --hard HEAD~1", "git merge heads/fix", "git log --oneline -n 1", "git reset --hard HEAD~1",
  "git merge fix~0", "git log --oneline -n 1", "git reset --hard HEAD~1", "git merge fix^0", "git log --oneline -n 1", "git reset --hard HEAD~1",
  "git merge fix~1^0", "git log --oneline -n 1", "git reset --hard HEAD~1", 'git merge -m "Bring it in" -m "Second part" fix', "git log -n 1", "git commit --amend -m Reworded", "git log -n 1",
  "git reset --hard HEAD~1", "git switch -c master", "git merge fix", "git log --oneline -n 1", "git switch --detach", "git merge", "git merge --quit", "git merge --no-ff --ff-only fix", "git merge --ff-only --no-ff fix~1"]);
parity("merge --abort: what it keeps, what it refuses", [...clash, edit("gone.txt", "g\n"), "git add .", c("Add a file"), "git switch fix", rm("docs/setup.md"), "git add -A", c("Drop the guide"),
  "git switch main", "git merge fix", "git status -s", "git merge --abort", "git reflog -n 2", "git status -s", "git merge fix", take("README.md", "theirs"), "git add README.md", name,
  "git merge --abort", "git status -s", "git add .", edit("docs/setup.md", "mine now\n"), "git merge --abort", "git status -s", rm("docs/setup.md"), "git merge --abort", "git status -s",
  "git merge fix", "git merge --quit", "git status", "git merge --quit", "git reset --hard", "git merge fix", "git restore --staged README.md", "git status", "git reset -- README.md", "git status -s", "git merge --abort"]);
parity("merge: two staged files stop a real merge, and the summary of a big change", ["git switch -c fix", edit("data/rows.txt", big), edit("empty.txt", ""),
  edit("a/very/long/folder/name/that/goes/on/and/on/for/a/while/file.txt", "x\n"), sub("README.md", "teh", "the"), "git add .", 'git commit -m "Big change"',
  edit("data/rows.txt", big.replaceAll("row 1", "line 1")), rm("src/router.js"), "git add -A", 'git commit -m "Second big change"', "git switch main",
  port, edit("zz.txt", "z\n"), "git add .", "git merge --no-ff fix", "git merge fix~1", "git status -s", "git merge fix", "git reset --hard HEAD~2", "git merge --no-ff fix", "git reset --hard HEAD~1",
  "git merge --squash fix", "git reset --hard", guide, c("Rename the guide"), "git merge fix"]);
parity("merge: leaving a merge by moving somewhere else", [...clash, "git merge fix", "git checkout -b other", "git status", "git checkout main", "git reset --hard", "git branch -D other",
  "git merge fix", "git switch nope", "git checkout --detach", "git checkout main", take("README.md", "theirs"), "git add .", "git switch fix", "git switch -", "git switch --detach",
  "git checkout main", "git status", "git checkout fix", "git status", "git log --oneline -n 2", "git switch main", "git merge fix", take("README.md", "ours"), "git add .",
  "git checkout --detach", "git status", "git switch main", "git merge --no-ff --ff-only fix", "git merge --ff-only --no-ff fix", "git log --oneline -n 1", "git reset --hard HEAD~1",
  "git merge --squash --ff-only fix", "git merge --no-ff --ff fix", "git merge --abort now", "git merge --continue now", "git merge fix", "git merge --continue", "git commit --no-edit", "git log -n 1"]);
parity("merge: files in conflict with no merge running", [...clash, "git merge fix", "git merge --quit", "git checkout", "git switch fix", "git switch --detach", "git status -s",
  "git commit -m x", "git reset --soft HEAD", "git merge fix", "git checkout -- README.md", "git restore README.md", "git switch -c other", "git status", "git branch -d fix",
  "git checkout fix README.md", "git status", "git switch main", "git merge fix", "git checkout", "git checkout main", "git checkout -", "git restore --staged .", "git status -s", "git reset --hard"]);
parity("merge: checkout that names nothing new, in the middle of a merge", [...clash, "git merge fix", take("README.md", "theirs"), "git add .", "git checkout", "git status",
  "git checkout HEAD", "git status", "git merge fix", "git reset --hard", "git merge fix", take("README.md", "theirs"), "git add .", "git checkout @", "git status", "git switch main",
  "git checkout HEAD", "git reflog -n 3", "git checkout @", "git reflog -n 3", "git status"]);
parity("merge: what a merge that could not start leaves in the reflog", ["git switch -c fix", typo, edit("notes.txt", "from fix\n"), "git add .", 'git commit -m "Fix and notes"', "git switch main",
  port, c("Change the port"), name, "git merge fix", "git reflog -n 1", "git status -s", "git add .", "git merge fix", "git reflog -n 2", "git status -s", "git reset --hard",
  edit("notes.txt", "mine\n"), "git merge fix", "git reflog -n 1", guide, "git merge fix", "git reflog -n 2", "git status -s", "git add docs", "git merge fix", "git reflog -n 3", "git status -s",
  "git restore --staged docs", rm("notes.txt"), "git merge fix", "git reflog -n 2", "git status -s", "git reset --hard HEAD~1", "git merge --ff-only fix", "git merge nope", "git reflog -n 1"]);
parity("merging a history with no commit in common is refused", ["git switch --detach HEAD~2", 'git commit --amend -m "Start over"', "git switch -c other", "git merge main", "git merge --squash main",
  "git merge --ff-only main", "git merge --no-ff main", "git status -s"]);
parity("a merge refused for staged changes puts them away and back, which restores a staged new file", ["git switch -c fix", typo, c("Fix"), "git switch main",
  port, c("Port"), edit("new.txt", "n\n"), "git add new.txt", rm("new.txt"), guide, "git add docs/setup.md", rm("docs/setup.md"), "git merge fix", "git status", "git reflog -n 2"],
  { noRefusals: true });

// Git lines up the files with the histogram diff, so a moved block keeps what the other side added inside it.
const plan = (...n) => n.map((x) => (typeof x === "number" ? `line ${x}` : x) + "\n").join("");
const moved = [edit("plan.txt", plan(0, 1, 2, 3, 4, 5, 6, 7)), "git add plan.txt", c("Add the plan"), "git switch -c fix", edit("plan.txt", plan(0, 1, 2, 3, 4, 5, "new 1", "new 2", 6, 7)),
  c("Add two steps"), "git switch main", edit("plan.txt", plan(0, 5, 6, 1, 2, 4, 7)), c("Reorder the plan")];
parity("a moved block keeps lines added inside it, in a pick and in a merge", [...moved, "git cherry-pick fix", "git status", "git reset --hard HEAD~1",
  "git merge fix", "git status", "git revert --no-edit HEAD~1", "git status"], { noRefusals: true });

// Two files that both sides changed, one that they deleted, one that you deleted, and one that nobody touched.
const sides = ["git switch -c fix", typo, port, rm("docs/setup.md"), sub("src/router.js", "", "// theirs\n"), "git add -A", 'git commit -m "Theirs"', "git switch main",
  tiny, sub("src/server.js", "8080", "7070"), guide, rm("src/router.js"), "git add -A", 'git commit -m "Mine"'];
const TAKES = ["git checkout .", "git restore .", "git checkout --ours README.md", "git status -s", "git checkout --theirs README.md src/server.js", "git checkout --theirs README.md", "git checkout --ours -- README.md", "git restore --theirs README.md", "git restore --ours .",
  "git status -s", "git diff", "git checkout --theirs docs/setup.md", "git checkout --ours docs/setup.md src/router.js", "git checkout --theirs .", "git checkout --ours --theirs README.md", "git checkout --theirs --ours README.md",
  "git checkout --ours", "git checkout --theirs --", "git checkout --ours main", "git checkout --ours HEAD", "git checkout --theirs fix README.md", "git checkout --ours main -- README.md", "git checkout --ours nope -- README.md",
  "git checkout --ours nope", "git checkout --ours README.md nope nope2", "git checkout --ours -b x", "git checkout --detach --theirs", "git restore --ours", "git restore --ours --staged", "git restore --ours --staged README.md",
  "git restore --theirs nope", "git restore --ours --theirs README.md", "git checkout README.md src/server.js", "git restore README.md src/server.js", "git checkout nope nope2", "git restore nope nope2",
  "git restore --theirs docs/setup.md", "git status -s", "git restore --ours docs/setup.md", "git restore --theirs .", "git status -s", "git restore --ours .", "git status -s"];
parity("merge: --ours and --theirs take one side of a file in conflict", [...sides, "git merge fix", ...TAKES, "git checkout --theirs README.md src/server.js", "git add README.md src/server.js", "git status -s",
  "git checkout --ours README.md", "git restore --theirs README.md", name, "git checkout --ours README.md", "git add -A", "git commit --no-edit", "git checkout --theirs README.md", "git log --oneline -n 3", "git status"], { noRefusals: true });
parity("rebase: --ours is the branch you rebase onto, and --theirs is your own commit", [...sides, "git rebase fix", ...TAKES, "git checkout --theirs README.md", "git checkout --ours src/server.js", "git add -A", "git status -s",
  "git rebase --continue", "git log --oneline -n 3", "git status"], { noRefusals: true });
parity("rebase: --ours everywhere leaves nothing of your commit", [...clash, "git rebase fix", "git checkout --ours README.md", "git add README.md", "git status", "git rebase --continue", "git log --oneline", "git status"], { noRefusals: true });
parity("cherry-pick, revert and stash pop: --ours and --theirs", [...clash, "git cherry-pick fix", "git checkout --theirs README.md", "git add README.md", "git cherry-pick --continue", tinyAfterTypo, c("Again"), "git revert HEAD~1", "git checkout --ours README.md", "git restore --theirs README.md",
  "git revert --abort", name, "git stash", sub("README.md", "Lumne", "Other"), c("Other name"), "git stash pop", "git checkout --theirs README.md", "git checkout --ours README.md", "git status -s", "git add README.md", "git status -s"], { noRefusals: true });
