import { parity, edit, rm } from "../helpers/parity.mjs";
import { typo, name, guide, c } from "../helpers/steps.mjs";

parity("status: clean, changed, staged, untracked", [
  "git status", "git status -s", "git status -sb", typo, "git status", "git status -s", "git add README.md", "git status", "git status -s",
  name, "git status", "git status -s", "git status -sb", edit("notes/todo.txt", "one\n"), edit("top.txt", "top\n"), "git status", "git status --short",
  rm("docs/setup.md"), "git status", "git status -s",
]);

parity("add: one file, a folder, everything", [
  typo, edit("notes/a.txt", "a\n"), edit("notes/deep/b.txt", "b\n"), rm("src/router.js"), "git add notes/a.txt", "git status -s", "git add notes", "git status -s",
  "git add .", "git status", edit("late.txt", "late\n"), rm("README.md"), "git add -A", "git status", "git add src/router.js", "git add src",
]);

parity("add: wrong turns", ["git add", "git add nope.txt", typo, "git add README.md nope.txt", "git status -s"]);

parity("restore: throw away a change, unstage a change", [
  typo, "git restore README.md", "git status", typo, "git add README.md", "git restore --staged README.md", "git status -s",
  "git add .", name, "git restore README.md", "git status -s", "git restore --staged .", "git status -s", rm("src/server.js"), "git restore src/server.js", "git status",
  edit("new.txt", "n\n"), "git add new.txt", "git restore --staged new.txt", "git status -s", "git restore", "git restore nope.txt", "git restore --staged nope.txt", "git restore new.txt",
]);
parity("restore --staged refuses a file in conflict that HEAD does not have, and changes nothing", ["git switch -c fix", guide, c("Rename the guide"), "git switch main",
  rm("docs/setup.md"), "git add -A", 'git commit -m "Drop the guide"', "git merge fix", edit("x.txt", "x\n"), "git add x.txt", "git restore --staged docs/setup.md",
  "git restore --staged .", "git status", "git restore --staged x.txt docs/setup.md", "git status -s"], { noRefusals: true });
