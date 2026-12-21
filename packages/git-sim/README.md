# git-sim

A git simulator, checked against real git. It runs in the browser with no server, and every command it knows is tested side by side with real git.

## What it covers

One project folder on one laptop, with these commands:

- `git status`, `git add`, `git restore`, `git commit` (with `-m`, `-a`, `--amend`, `--no-edit`, `--allow-empty`)
- `git diff`, `git log`, `git show`, `git reflog`
- `git branch`, `git switch`, `git checkout`, `git reset`
- `git merge` (with `--no-ff`, `--ff-only`, `--squash`, `--continue`, `--abort`)
- `git cherry-pick`, `git revert`, `git rebase` (with `--onto`, `--continue`, `--skip`, `--abort`, `--quit`)
- `git stash`, `git stash push -m`, `list`, `apply`, `pop` and `drop`

Each command changes a plain JSON world: commits, branches, HEAD, the index, the files and the reflog. The same world can be saved and loaded again.

## How the tests work

- **Side by side.** Each script in `tests/parity/` runs its steps in the simulator and in a real git repository in a temp folder. After every step both sides must agree on HEAD, every branch, the index, every file, the status, the stash list, any operation in progress, the exit code, and the printed text.
- **Random walks.** `tests/parity/walks.test.mjs` runs 12 walks of 120 random commands against real git and compares the state after each one. The walks only make clear line edits: each changed line is new and appears once. A walk fails if the simulator refuses more than 5 commands in 100.
- **Longer walks.** `node tests/tools/long-walk.mjs <seed> <steps>` runs one longer walk. When it fails, it prints the seed, the step and every input so far, ready to paste into a script.
- **Invariants.** `tests/invariants.test.mjs` runs 20,000 random commands, some of them nonsense, in the simulator alone. The world must stay whole, and every event must match what changed.
- **Speed and size.** With 200 commits, a command and the board view take under 5 ms. The engine has a size limit after minify and gzip.

Run `pnpm build` and then `pnpm test`. The tests need git 2.40 or newer. The scripts copy the exact words of git 2.56, so with any other version they check state and exit codes only, and say so once.

## Known differences

- **No editor.** `git commit` and `git commit --amend` without a message stop with a note. Real git opens a text editor.
- **Squash needs a message.** After `git merge --squash`, `git commit` needs `-m`.
- **No rename detection.** A moved file shows as one deleted file and one new file. In a merge, cherry-pick or rebase, git follows a moved file and brings the other side's changes into it. The simulator sees a file deleted on one side and changed on the other, and stops with a conflict.
- **Files in conflict in a diff.** For a file with conflict markers, git's plain `git diff` shows both sides at once (`diff --cc`). The simulator prints `* Unmerged path <file>`, the line git prints for `git diff --staged`. `git diff HEAD` shows the markers, as in git. `git show` of a merge prints no diff, where git shows the lines a conflict fix changed.
- **No hint lines.** Git's own `hint:` lines and the long detached HEAD advice are not printed.
- **Plain names only.** File and branch names use letters, digits, dot, dash, underscore and slash. A file cannot be called `.gitignore`, `.gitattributes` or `.gitmodules`, or use a name like `constructor` that the engine keeps for itself.
- **Clean text only.** Files end with a newline and have no Windows line ends. A file has at most 400 lines.
- **Merges it cannot follow.** Branches merged into each other both ways, merging more than one branch at once, and a file against a folder of the same name stop with a note.
- **Free text in diffs.** For text with repeated lines, a diff or a conflict can be laid out differently from git's. For clear line edits it is the same. Git also moves some hunks to line up with blank lines and indents, and merges use their own line matching. The simulator uses one line diff for both.
- **Commands and flags that are missing.** They stop with a note that names them. For example `git tag`, `git log --graph`, `git rebase -i`, `git stash -u`, `git stash show`, ranges and `-x` in `git cherry-pick`, and `--allow-unrelated-histories`. The same goes for the revision forms `ORIG_HEAD`, `@{-1}`, `HEAD:README.md`, `:/text`, `HEAD^{commit}` and dates like `HEAD@{yesterday}`.
- **Only HEAD has a reflog.** In git, `@{1}` and `main@{1}` read a branch's own reflog. The simulator keeps only HEAD's reflog, so these forms stop with a note. `HEAD@{1}` works. So does `@{1}` while HEAD is detached, because git then reads HEAD's reflog too.
- **Typo suggestions are shorter.** For a mistyped command, git suggests the nearest of all its commands. The simulator picks from the commands it has or names in its notes, and it suggests nothing for one or two letters. So `git dif` gets only `diff`, where git also lists `config`, `difftool`, `init` and `refs`.
- **Short notes instead of usage text.** When a command gets words it cannot use, real git prints its whole usage text. The simulator prints one short note.
- **Ambiguous names warn less.** When a branch name also looks like the start of a commit id, git warns in every command. The simulator warns only in `git log`, `git diff` and `git show`.
- **One operation at a time.** Real git can start some commands on top of one that stopped, like a cherry-pick in a merge whose conflicts are fixed, or a merge in a stopped revert. The simulator asks you to finish or abort the first one. For the same reason it does not start a cherry-pick or revert of several commits while files are in conflict: git would leave that run waiting too. A cherry-pick or revert that would stop while the other kind waits is refused too.
- **An untracked file in a rebase's way.** When a commit that a rebase copies would overwrite a file git does not track, real git stops the rebase there, so you can move the file and continue. The simulator stops before the rebase starts and changes nothing.
