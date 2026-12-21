import { parity, edit, rm, sub } from "../helpers/parity.mjs";
import { YOU, MIRA, README } from "../helpers/seed.mjs";
import { typo, name, port, c } from "../helpers/steps.mjs";

parity("commit: the usual path", [typo, 'git commit -m "Fix a typo"', "git add README.md", 'git commit -m "Fix a typo"', "git status",
  'git commit -m "Nothing here"', 'git commit --allow-empty -m "An empty one"', "git status -s"]);
parity("commit -a takes changed and deleted files but not new ones", [name, edit("new.txt", "new\n"), rm("docs/setup.md"), c("Tidy up"), "git status -s",
  port, 'git commit -a -m "Change the port"', "git status"]);
parity("commit: new files, deleted files, folders", [edit("notes/a.txt", "a\n"), edit("notes/b.txt", "b\nbb\n"), edit("empty.txt", ""), rm("src/router.js"),
  "git add -A", 'git commit -m "Move things"', "git status"]);
parity("commit --amend replaces the commit and keeps its author", ['git commit --amend -m "Write the setup guide again"', typo, "git add .", 'git commit -m "Fix a tpyo"',
  'git commit --amend -m "Fix a typo"', name, "git add .", "git commit --amend --no-edit", "git status", port, 'git commit -a --amend -m "Fix two typos and the port"']);
parity("commit messages: two -m, spaces around, other alphabets, empty", [typo, "git add .", 'git commit -m "Fix a typo" -m "The word was teh."',
  name, "git add .", "git commit -m '  café ☕  '", port, "git add .", 'git commit -m ""', "git status -s", "git commit -m '   '"]);
parity("commit: only untracked files, a long message, an amend with nothing new", [edit("new.txt", "n\n"), 'git commit -m "Nothing staged"',
  'git commit -am "Still nothing"', typo, "git commit -am 'A very long first line that goes on and on to see how git cuts it in the summary line it prints'",
  'git commit --amend --allow-empty -m "Same tree"', "git commit --amend --no-edit", "git commit --no-edit"]);
parity("commit messages: many lines, a first paragraph of two lines, a # at the start", [typo, "git add .", 'git commit -m "\n\na\n\n\n\nb  \n\n"',
  name, "git add .", 'git commit -m "one\ntwo\n\nthree"', port, "git add .", 'git commit -m "#1 is fixed"', "git commit --amend -m 'tab\there'", "git commit -m x -m"]);
parity("commit: an amend that would empty the commit, and -a after undoing a staged change", [typo, "git add .", 'git commit -m "Fix a typo"',
  sub("README.md", "the small", "teh small"), "git add .", "git commit --amend --no-edit", "git status -s", 'git commit --amend --allow-empty -m "Now empty"',
  typo, "git add .", sub("README.md", "the small", "teh small"), 'git commit -am "Nothing left"', "git status -s", "git commit --no-edit", "git status -s"]);
parity("commit: amend the very first commit", ['git commit --amend -m "Begin"', edit("a.txt", "a\n"), "git add .", "git commit --amend --no-edit", 'git commit --allow-empty -m "Second"'],
  { scenario: { user: YOU, seed: [{ by: MIRA, message: "Start", files: { "README.md": README } }] } });
parity("add: dot works in a project with no files", [rm("README.md"), rm("src/server.js"), rm("src/router.js"), rm("docs/setup.md"), "git add -A",
  'git commit -m "Empty it"', "git add .", "git add ./", "git add -A", "git restore .", "git status"]);
