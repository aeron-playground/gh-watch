import { nearest, parseLine, type Line, type Result, type Span } from "./cli.ts";
import type { ErrCode } from "./errors.ts";
import { sideOf } from "./git/add.ts";
import { blobText } from "./objects.ts";
import { matchPaths } from "./paths.ts";
import { inProject, laptopOf } from "./places.ts";
import { headBranch } from "./refs.ts";
import { SHELL_COMMANDS } from "./shell.ts";
import { FORK, ORIGINAL, type World } from "./world.ts";

// What a hint can read: the world after the command, the line's words, and names made from both.
interface At { w: World; words: string[]; args: string[]; r: Result; br: string; file: string; said: string; up: string }
type Hint = string | ((a: At) => string);

const stash = (verb: string) => `Your changes are in the way. Commit them, or \`git stash\` them, then ${verb} again.`;
const CONFLICTS = "Fix the conflicts first. `git status` lists the files left.";
const busy = (k: string) => `A ${k} is still going. \`git ${k} --continue\` finishes it, \`git ${k} --abort\` stops it.`;
const idle = (k: string) => `No ${k} is going on, so there is nothing to finish or stop.`;
const NO_NAME = "Git cannot find that name. `git branch -a` lists the branches, `git log --oneline` the commits.";
const NO_BRANCH = "No branch has that name. `git branch` lists yours.";
const NO_FILE = "No file has that name. `git status` lists the files that changed.";
const ONE = "Those options do not go together. Use one at a time.";
const STUCK = "A file is in the way, and git will not lose it. `git status` shows what is there.";
const BRANCH_NAME = "Use letters, numbers and dashes, like `git switch -c fix-typo`.";
const NOTE = "The note above says what works here. `help` lists what the simulator knows.";
const NO_REMOTE = "No remote has that name. `git remote -v` lists yours.";
const NOT_THERE = "That branch is not on the remote. `git branch -r` lists the ones you know.";
const NO_ITEM = "Nothing here has that name. `ls` shows what is here.";
const ON_NONE = "You are on no branch. `git switch -c my-work` makes one here.";
const CODE = "One part of the line came from a web page. Type it again by hand.";

// Where the learner's project is, or how to get one.
function getIn(a: At): string {
  if (laptopOf(a.w)) return "Your project is in the folder lumen. Go in with `cd lumen`."; // cd never enters a subfolder, so this is home
  if (a.w.repos[FORK]) return "You have no copy on this computer yet. Get one with `gh repo clone you/lumen`.";
  if (a.w.repos[ORIGINAL]) return "Make your own copy first: `gh repo fork lumen-dev/lumen --clone`.";
  return "This world has no project yet.";
}
// Inside a project that is not on GitHub: how to give gh one.
function noGitHub(a: At): string {
  if (!inProject(a.w)) return getIn(a);
  if (a.w.repos[FORK]) return "Point this project at your fork: `git remote add origin https://github.com/you/lumen.git`.";
  if (a.w.repos[ORIGINAL]) return "Fork the project on GitHub first: `gh repo fork lumen-dev/lumen`.";
  return "This project is only on your laptop, so gh cannot help.";
}
// Where to push when GitHub refused: a remote at your fork, or how to make one.
function ownCopy(a: At): string {
  const remotes = laptopOf(a.w)?.remotes ?? {};
  const mine = Object.keys(remotes).find((r) => remotes[r].includes(FORK));
  if (mine) return `You can only push to your own fork. Push there: \`git push ${mine} ${a.br}\`.`;
  if (!a.w.repos[FORK]) return "You can only push to your own copy. Make one with `gh repo fork`.";
  return `Add your fork as a remote: \`git remote add fork https://github.com/you/lumen.git\`, then \`git push -u fork ${a.br}\`.`;
}
// How to stop what is going on: the merge, rebase or pick that is in the way.
const stop = (a: At) => `Fix the conflicts, or stop with \`git ${laptopOf(a.w)?.work?.op?.kind ?? "merge"} --abort\`.`;
// Cherry-pick and revert share their errors. The word is what is going on, or else what was typed.
const pickWord = (a: At): string => {
  const k = laptopOf(a.w)?.work?.op?.kind;
  return k === "cherry-pick" || k === "revert" ? k : a.words[1] === "revert" ? "revert" : "cherry-pick";
};
const pick = (say: (k: string) => string) => (a: At) => say(pickWord(a));
const finish = (op: string, then: string) => (a: At) => `Fix ${a.file}, then \`git add ${a.file}\` and \`git ${then}\`. \`git ${op} --abort\` undoes it all.`;
const leave = (a: At) => `That is the branch you are on. Switch away first, like \`git switch ${a.br === "main" ? "-c other" : "main"}\`.`;
const solve = (a: At) => `${a.file} is in a conflict. Fix it, then \`git add ${a.file}\`.`;
const pushTo = (a: At) => `Your branch follows nothing yet. \`git push -u origin ${a.br}\` sends it and remembers where it goes.`;
const pullWith = (flag: string) => (a: At) => `\`git pull ${flag}${a.args.length ? " " + a.args.join(" ") : ""}\``;

// Built on first use: a table made when the file loads would end up in the page's start code.
const table = (): Record<ErrCode, Hint> => ({
  "shell.no-such-file": (a) => (a.words[0] === "cd" && !laptopOf(a.w) ? getIn(a) : NO_ITEM),
  "shell.is-a-folder": "That is a folder, not a file. `ls` shows the files here.",
  "shell.not-a-folder": "That is a file, not a folder. `ls` shows the folders here.",
  "shell.exists": "Something with that name is here already. Pick another name.",
  "shell.too-many-args": "Give it one name at a time.",
  "shell.ls-missing": NO_ITEM,
  "sim.crash": "This is the simulator's fault, not yours. Nothing changed, so try another way.",
  "clone.exists": "You have a folder called lumen already. Go in with `cd lumen`.",
  "clone.not-found": (a) => a.w.repos[FORK] ? "Check the address. Your fork is `git clone https://github.com/you/lumen.git`." : "Check the address. Or fork and clone in one go: `gh repo fork lumen-dev/lumen --clone`.",
  "fetch.no-remote-ref": NOT_THERE,
  "fetch.some-failed": "The other remotes were fetched. `git remote -v` shows the address that failed.",
  "pull.detached": "You are on no branch. `git switch main` first, then pull again.",
  "pull.dirty": "Put your changes away with `git stash`. Pull, then get them back with `git stash pop`.",
  "pull.diverged": (a) => `Both sides have new commits. Choose how to join them: ${pullWith("--rebase")(a)} or ${pullWith("--no-rebase")(a)}.`,
  "pull.fetch-failed": "The fetch failed, so nothing came in. `git remote -v` shows your remotes.",
  "pull.gone": "That branch is gone from GitHub. `git branch --unset-upstream` stops following it.",
  "pull.no-branch": (a) => `Name the branch too, like \`git pull ${a.args[0] ?? a.up} main\`.`,
  "pull.no-tracking": (a) => `Your branch follows nothing yet. Name what to pull, like \`git pull ${a.up} main\`.`,
  "pull.not-ff": (a) => `Both sides changed, so it cannot fast-forward. ${pullWith("--rebase")(a)} puts your commits on top.`,
  "pull.unmerged": CONFLICTS,
  "push.bad-dst": (a) => `Git needs a branch to push here. Push one of yours, like \`git push origin ${a.br}\`.`,
  "push.bad-src": "You have no branch or commit with that name. `git branch` lists yours.",
  "push.detached": ON_NONE,
  "push.no-destination": (a) => a.w.repos[FORK] ? "This project has no remote yet. Add one: `git remote add origin https://github.com/you/lumen.git`." : "Make a copy on GitHub first: `gh repo fork lumen-dev/lumen`.",
  "push.no-upstream": pushTo,
  "push.other-name": (a) => `Your branch follows a branch with another name. Say where: \`git push origin ${a.br}\`.`,
  "push.no-remote-ref": NOT_THERE,
  "push.rejected": (a) => {
    const e = a.r.events.find((x) => x.type === "rejected");
    const reason = e && e.type === "rejected" ? e.reason : "fetch-first";
    if (reason === "stale") return "Someone pushed since your last fetch. Run `git fetch` and look before you push again.";
    if (reason === "non-fast-forward") return `If you rewrote ${a.br} on purpose, \`git push --force-with-lease\` replaces it. If not, \`git pull --rebase\` first.`;
    return "GitHub has commits you do not have yet. `git pull --rebase` brings them in, then push again.";
  },
  "remote.no-rights": ownCopy,
  "remote.not-a-repo": NO_REMOTE,
  "remote.not-found": "No project on GitHub has that address. `git remote -v` shows yours.",
  "gh.detached": "You are on no branch. Switch to the one you pushed.",
  "gh.need-method": (a) => `Say how to merge, like \`gh pr merge ${a.args.find((x) => /^\d+$/.test(x)) ?? 1} --merge\`. Or use --squash or --rebase.`,
  "gh.need-title": "Let gh take them from your commits: `gh pr create --fill`.",
  "gh.not-fork": "Sync your fork, not the original: `gh repo sync you/lumen`.",
  "gh.not-mergeable": (a) => `Bring main into your branch with \`git pull --rebase ${a.up} main\`. Fix the conflicts, then push.`,
  "gh.diverged": "Your fork has commits that the original lacks. `gh repo sync you/lumen --force` throws them away.",
  "gh.pr-not-open": "That pull request is finished. `gh pr list` shows the open ones.",
  "gh.no-branch": "Its branch was deleted. `gh pr list` shows the open ones.",
  "gh.no-commits": "Your branch has nothing new yet. Commit and push a change first.",
  "gh.no-pr": "There is no such pull request. `gh pr create --fill` opens one.",
  "gh.no-repo": noGitHub,
  "gh.not-pushed": (a) => `Push your branch first: \`git push -u origin ${a.br}\`.`,
  "gh.on-base": "Make a branch for your change first, like `git switch -c fix-typo`.",
  "gh.pr-exists": "A branch has one pull request. New commits you push join it: `gh pr view` shows it.",
  "gh.not-found": "The project here is lumen-dev/lumen. Your fork of it is you/lumen.",
  "gh.unknown": (a) => { // gh's own words name the closest word, and "for gh pr" says which word was wrong
    const t = a.said.match(/\n\t(\S+)/), at = /for "gh \w+"/.test(a.said) ? 2 : 1;
    return t ? `Did you mean \`${[...a.words.slice(0, at), t[1], ...a.words.slice(at + 1)].join(" ")}\`?` : "Pretend gh knows repo, pr and auth, like `gh pr list`.";
  },
  "sim.bad-action": "This is the page's fault, not yours. Reload it if it happens again.",
  "sim.bad-path": "Use a plain file name inside the project, like notes.txt.",
  "sim.path-is-folder": "That is a folder. Pick a file inside it.",
  "sim.file-too-big": "The simulator keeps files small. Make this one shorter.",
  "sim.too-many-files": "The simulator has no room for more files. Remove one first.",
  "sim.no-such-file": "`ls` shows the files that are here.",
  "sim.unknown-command": (a) => { const n = nearest(a.words[0] ?? "", ["git", "gh", ...Object.keys(SHELL_COMMANDS)]); return n.length ? `Did you mean \`${[n[0], ...a.words.slice(1)].join(" ")}\`?` : "`help` lists the commands the simulator knows."; },
  "sim.not-yet": "`help` lists the commands the simulator has today.",
  "sim.unknown-flag": "The simulator knows only the common options. Leave that one out.",
  "sim.unclosed-quote": "Close the quote. Every \" or ' needs a partner.",
  "sim.curly-quotes": "Type straight quotes \" or ' instead. Curly ones come from copying a web page.",
  "sim.odd-space": CODE,
  "sim.odd-dash": CODE,
  "sim.not-supported": NOTE,
  "sim.too-long": "Make the line shorter.",
  "sim.no-editor": "The message goes on the line, like `git commit -m \"Fix a typo\"`.",
  "sim.editor": "Click a file in the Files panel to change it.",
  "sim.bad-branch-name": BRANCH_NAME,
  "git.unknown-command": (a) => { const t = a.said.match(/\n\t(\S+)/); return t ? `Did you mean \`git ${[t[1], ...a.words.slice(2)].join(" ")}\`?` : "`help` lists the git commands the simulator knows."; },
  "git.flag-needs-value": "That option needs a value right after it.",
  "add.no-match": NO_FILE,
  "restore.no-paths": (a) => `Name the files to restore, like \`git restore ${a.file}\`.`,
  "restore.no-match": NO_FILE,
  "restore.unmerged": solve,
  "git.bad-revision": NO_NAME,
  "git.ambiguous-argument": NO_NAME,
  "git.no-upstream": (a) => laptopOf(a.w)?.remotes?.origin ? pushTo(a) : "Your branch follows nothing, and there is no remote yet.",
  "git.not-a-number": "Give a number there, like `git log -3`.",
  "git.no-repo": getIn,
  "branch.bad-name": BRANCH_NAME,
  "branch.bad-upstream": "Follow a remote label, like `git branch -u origin/main`.",
  "branch.detached": ON_NONE,
  "branch.missing": NO_BRANCH,
  "branch.no-upstream": "That branch follows nothing. `git branch -u origin/main` makes it follow origin/main.",
  "branch.exists": (a) => `That name is taken. Switch to it with \`git switch ${a.said.match(/'([^']+)'/)?.[1] ?? "main"}\`, or pick another name.`,
  "branch.not-found": NO_BRANCH,
  "branch.no-such-branch": NO_BRANCH,
  "branch.current": leave,
  "branch.in-use": leave,
  "branch.not-merged": (a) => { const b = a.said.match(/'([^']+)'/)?.[1] ?? a.br; return `Its commits are on no other branch. \`git branch -D ${b}\` deletes it anyway, and they are lost.`; },
  "branch.name-required": "Name the branch, like `git branch -u origin/main main`.",
  "branch.ref-clash": "A branch name cannot sit inside another branch's name. Pick another name.",
  "branch.bad-start": NO_NAME,
  "branch.no-current": "You are on no branch, so name the one you mean.",
  "switch.blocked": stash("switch"),
  "switch.need-branch": (a) => `That is a commit, not a branch. \`git switch --detach ${a.args[0] ?? "HEAD"}\` goes there anyway.`,
  "switch.bad-ref": "No branch has that name. `git branch -a` lists them all.",
  "switch.many-remotes": (a) => `Two remotes have that branch. Say which: \`git switch --track origin/${a.args[0] ?? "main"}\`.`,
  "switch.missing": "Name a branch, like `git switch main`.",
  "checkout.no-match": NO_FILE,
  "checkout.unmerged": solve,
  "checkout.no-side": (a) => { const f = /path '(.+?)'/.exec(a.said)?.[1] ?? a.file; return `That side has no ${f}. Take the other side or \`rm ${f}\`, then \`git add ${f}\`.`; },
  "checkout.side": (a) => `This option only takes files, like \`git ${a.words[1] === "restore" ? "restore" : "checkout"} --ours ${a.file}\`.`,
  "remote.bad-name": "Use a plain word for a remote, like origin or upstream.",
  "remote.exists": "That remote is here already. `git remote -v` shows where it points.",
  "remote.missing": NO_REMOTE,
  "reset.paths-with-mode": (a) => `With file names, leave out --hard and --soft, like \`git restore --staged ${a.file}\`.`,
  "commit.nothing": (a) => `Stage a change first, like \`git add ${a.file}\`. \`git status\` shows what changed.`,
  "commit.amend-empty": "That would leave an empty commit. `git log --oneline -3` shows yours.",
  "commit.empty-message": "Write a message between the quotes, like `git commit -m \"Fix a typo\"`.",
  "commit.unmerged": (a) => `Fix ${a.file}, then \`git add ${a.file}\` before you commit.`,
  "commit.amend-in-merge": "Finish the merge with `git commit`, or stop it with `git merge --abort`.",
  "commit.paths-with-all": "Use -a or file names, not both. `git commit -am \"Fix a typo\"` takes every change.",
  "commit.partial-in-merge": "A merge commits every file at once. `git add` what you fixed, then a plain `git commit`.",
  "commit.no-match": NO_FILE,
  "commit.amend-in-pick": "Finish the cherry-pick first: `git cherry-pick --continue`.",
  "merge.conflict": finish("merge", "commit"),
  "merge.blocked": stash("merge"),
  "merge.failed": stash("merge"),
  "merge.unmerged": CONFLICTS,
  "merge.in-progress": busy("merge"),
  "merge.no-merge": idle("merge"),
  "merge.undo-blocked": STUCK,
  "merge.bad-options": ONE,
  "merge.no-remote": "Name what to merge, like `git merge origin/main`.",
  "merge.bad-name": NO_NAME,
  "merge.not-ff": "Both sides changed, so it cannot fast-forward. Leave out --ff-only to make a merge commit.",
  "merge.unrelated": "These two share no commit, so the simulator cannot join them.",
  "switch.in-progress": stop,
  "switch.unmerged": stop,
  "reset.in-merge": "Stop the merge with `git merge --abort` first.",
  "merge.in-pick": pick(busy),
  "pick.conflict": (a) => finish(pickWord(a), `${pickWord(a)} --continue`)(a),
  "pick.empty": pick((k) => `That change is ${k === "revert" ? "undone" : "here"} already. \`git ${k} --skip\` moves on.`),
  "pick.dirty": pick(stash),
  "pick.unmerged": CONFLICTS,
  "pick.merge-commit": "That is a merge commit. Use one of the commits it joined instead.",
  "pick.blocked": pick(stash),
  "pick.in-progress": pick(busy),
  "pick.none": pick(idle),
  "pick.nothing-to-skip": pick(idle),
  "pick.wrong-kind": "Something else is going on. `git status` says what.",
  "pick.undo-blocked": STUCK,
  "pick.bad-options": ONE,
  "branch.rebasing": busy("rebase"),
  "rebase.conflict": finish("rebase", "rebase --continue"),
  "rebase.no-upstream": "Name what to rebase onto, like `git rebase main`.",
  "rebase.dirty": stash("rebase"),
  "rebase.unresolved": CONFLICTS,
  "rebase.blocked": stash("rebase"),
  "rebase.branch-moved": "Your branch moved during the rebase. `git rebase --abort` goes back to where you began.",
  "rebase.none": idle("rebase"),
  "rebase.in-progress": busy("rebase"),
  "rebase.bad-upstream": NO_NAME,
  "rebase.bad-onto": NO_NAME,
  "rebase.bad-options": ONE,
  "rebase.abort-blocked": STUCK,
  "rebase.skip-blocked": STUCK,
  "stash.unmerged": CONFLICTS,
  "stash.push-unmerged": CONFLICTS,
  "stash.apply-unmerged": CONFLICTS,
  "stash.conflict": (a) => `Fix ${a.file}, then \`git add ${a.file}\`. The stash is kept until you \`git stash drop\` it.`,
  "stash.blocked": "Your changes are in the way. Commit them first.",
  "stash.none": "You have no stash. `git stash` makes one.",
  "stash.bad-ref": "No stash has that name. `git stash list` shows yours.",
});
let HINTS: Record<ErrCode, Hint> | undefined;

// Text with `commands` in backticks, as spans: the commands get the cmd tone.
function spans(text: string): Span[] {
  return text.split("`").map((t, i): Span => (i % 2 ? { text: t, tone: "cmd" } : { text: t })).filter((s) => s.text);
}

export const marked = (text = "") => /^(<{7}|>{7}) /m.test(text); // a marker line of a conflict is in it

// Git takes marker lines like any other text, so a beginner can commit them without a word from git.
// And after a command took one side of a file, git still waits for git add.
function leftMarkers(w: World, words: string[]): Line | null {
  const { index = {}, files = {} } = laptopOf(w)?.work ?? {}, side = sideOf(words);
  const asked = (p: string) => words.slice(2).some((x) => !x.startsWith("-") && matchPaths(x, [p])[0]);
  const taken = side && Object.keys(index).filter((p) => !index[p].id && !marked(files[p]) && asked(p)).join(" ");
  if (taken) return { kind: "hint", spans: spans(`Next: \`git add ${taken}\`.`) };
  if (words[0] !== "git" || (words[1] !== "add" && words[1] !== "commit")) return null;
  const path = Object.keys(index).find((p) => index[p].id && marked(blobText(w.objects, index[p].id)));
  return path ? { kind: "hint", spans: spans(marked(files[path]) ? `${path} still has the marker lines of the conflict. Git does not check that, so take them out.`
    : `Git still has an older copy of ${path}, with the marker lines. \`git add ${path}\` gives it the file as it is now.`) } : null;
}

// A way out of an error: what it means, then what to type. After a success, only a word about leftover markers, or about the git add that is still missing.
export function hintFor(w: World, line: string, r: Result): Line | null {
  const parsed = parseLine(line);
  if (r.code === 0) return "err" in parsed ? null : parsed.parts.map((p) => leftMarkers(w, p.words)).find((h) => h) ?? null;
  const first = "err" in parsed ? undefined : parsed.parts.find((p) => p.words[0] === "git" || p.words[0] === "gh"); // for a result without at
  const words = "err" in parsed ? [] : (r.at ? parsed.parts[r.at.part]?.words : first?.words) ?? parsed.parts[0]?.words ?? [];
  const laptop = laptopOf(w), index = laptop?.work?.index ?? {};
  const torn = Object.keys(index).find((p) => !index[p].id); // a file with a conflict
  const a: At = {
    w, words, r,
    args: words.slice(words[0] === "gh" ? 3 : 2).filter((x) => !x.startsWith("-")),
    br: (laptop && headBranch(laptop)) ?? "main",
    file: torn ?? "README.md",
    said: r.lines.map((l) => l.spans.map((s) => s.text).join("")).join("\n"),
    up: laptop?.remotes?.upstream ? "upstream" : "origin",
  };
  const hint = r.err ? (HINTS ??= table())[r.err] : "`git status` shows where things stand.";
  return { kind: "hint", spans: spans(typeof hint === "string" ? hint : hint(a)) };
}
