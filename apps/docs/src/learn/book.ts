// The git book, page by page. The side menu, the links with the lessons and the tests all read this table.
import type { Scenario } from "@gh-watch/git-sim/start";
import { LUMEN, LUMEN_CLONED } from "./lessons/lumen.ts";

export interface Page {
  slug: string; // the first page has none
  start?: keyof typeof STARTS; // where the examples of the page begin, "alone" when missing
  before?: string[]; // what happened before the first example: commands, or "edit path|from|to"
  steps?: [lesson: string, step: string][]; // the lesson steps that practise it
  scene?: string; // the start of the playground that fits it, "Just cloned" when missing
  own?: true; // the simulator does not know its commands, so the reader tries them in a project of their own
}

// alone: the same project, before it has anything to do with GitHub.
export const STARTS = { alone: { ...LUMEN_CLONED, start: "laptop" }, github: LUMEN, cloned: LUMEN_CLONED } satisfies Record<string, Scenario>;

const first = (...steps: string[]) => steps.map((s): [string, string] => ["first-contribution", s]);
const conflicts = (...steps: string[]) => steps.map((s): [string, string] => ["conflicts", s]);
const FAST = "edit README.md|It starts in one second.|It starts in half a second.", SAVED = 'git commit -am "Say how fast it starts"', PORT = "edit src/server.js|8080|9090";
const NEWER = ["git switch main", "jonas src/server.js|8080|9090|Use port 9090", "git pull upstream main"]; // main has a commit from Jonas
const TIP = "jonas docs/ports.md||Use port 3000 when 8080 is taken.|Add a tip about ports";
const FASTER = ["git switch -c faster-start", FAST, SAVED];
const NODE = "edit docs/setup.md|Install Node first.|Install Node 22 first.";
const FIXUP = `git config sequence.editor "sed -i -e '2s/^pick/reword/' -e '3{h;d}' -e '4{s/^pick/fixup/;G}'" && git config core.editor "sed -i s/Nod/Node/"`; // what the reader changes in the editor
const HOOK = `git config core.hooksPath .git/hooks && mkdir -p .git/hooks && printf '%s\\n' '#!/bin/sh' 'if git diff --staged | grep -q "^+.*TODO"; then' '  echo "There is still a TODO in this commit."' '  exit 1' 'fi' > .git/hooks/pre-commit`; // the script on the page

export const BOOK: { title: string; pages: Page[] }[] = [
  { title: "Start", pages: [
    { slug: "" },
    { slug: "install", own: true },
    { slug: "name-and-login", own: true, start: "github" },
    { slug: "first-project", own: true, start: "github" },
  ] },
  { title: "How git thinks", pages: [
    { slug: "commits" },
    { slug: "three-places", before: [FAST] },
    { slug: "branches", steps: first("branch", "cleanup") },
    { slug: "head", scene: "branch" },
    { slug: "remotes", start: "cloned", steps: first("fork", "clone", "cd", "upstream") },
  ] },
  { title: "Every day", pages: [
    { slug: "status", start: "cloned", before: [FAST], steps: [...first("look"), ...conflicts("where")] },
    { slug: "add", before: [FAST], steps: [...first("typo", "stage"), ...conflicts("add", "add-2")] },
    { slug: "commit", before: [FAST], steps: [...first("commit", "review"), ...conflicts("save")] },
    { slug: "messages" },
    { slug: "diff", scene: "branch", before: [FAST] },
    { slug: "history", scene: "branch", before: [...FASTER, "git switch main", PORT, 'git commit -am "Use port 9090"'] },
    { slug: "ignore", own: true },
    { slug: "remove-and-rename", own: true, before: ["git config diff.renames true", "git config status.renames true"] }, // git's defaults, which the test project turns off
  ] },
  { title: "Branches", pages: [
    { slug: "switch", scene: "branch", start: "cloned", before: [...FASTER, "git switch main", "git push -q origin main:port-tips"] },
    { slug: "merge", scene: "branch", before: [...FASTER, "git switch main"], steps: conflicts("merge") },
    { slug: "rebase", scene: "behind", start: "cloned", before: [...FASTER, ...NEWER, "git switch faster-start"], steps: [...first("rebase"), ...conflicts("rebase")] },
    { slug: "merge-or-rebase", scene: "behind", start: "cloned", before: [...FASTER, "git branch by-merge", "git switch -c by-rebase", ...NEWER] },
    { slug: "conflicts", scene: "conflict", start: "cloned", before: [...FASTER, "jonas README.md|It starts in one second.|It starts in one second on any laptop.|Say that it works on any laptop", "git fetch upstream"], steps: conflicts("choose", "continue", "abort", "once-more", "write") },
    { slug: "stash", before: [FAST] },
  ] },
  { title: "Work with others", pages: [
    { slug: "fetch-and-pull", scene: "behind", start: "cloned", before: [TIP, "mira README.md|Made by the Lumen team.|Made by the Lumen team and its helpers.|Thank our helpers"], steps: [...first("fetch", "pull"), ...conflicts("faster", "again")] },
    { slug: "push", scene: "branch", start: "cloned", before: FASTER, steps: [...first("push"), ...conflicts("push")] },
    { slug: "rejected", scene: "pr", start: "cloned", before: [...FASTER, "git push -u origin faster-start"], steps: [...first("rejected", "lease"), ...conflicts("force")] },
    { slug: "pull-requests", scene: "branch", steps: [...first("pr", "merged"), ...conflicts("open")] },
    { slug: "review", scene: "pr", start: "cloned", before: ["git push -q upstream main:port-tips", TIP.replace("jonas ", "jonas lumen-dev/lumen:port-tips "), "git fetch -q upstream", "git push -q upstream upstream/port-tips:refs/pull/12/head", "git push -q upstream --delete port-tips", ...FASTER, "git push -u origin faster-start"], steps: first("push-again") },
    { slug: "keep-up", scene: "behind", start: "cloned", before: [...FASTER, "git push -u origin faster-start", "mira README.md|It starts in one second.|It starts in half a second.|Say how fast it starts (#12)", TIP], steps: first("push-main") },
    { slug: "whole-way", scene: "empty" },
  ] },
  { title: "Undo and rescue", pages: [
    { slug: "undo", scene: "branch", before: [FAST, SAVED] },
    { slug: "restore", before: [FAST] },
    { slug: "amend", scene: "branch", before: [FAST, SAVED] },
    { slug: "reset", scene: "branch", before: [FAST, SAVED, PORT, 'git commit -am "Use port 9090"'] },
    { slug: "revert", scene: "branch", before: [FAST, SAVED, PORT, 'git commit -am "Use port 9090"'] },
    { slug: "wrong-branch", scene: "branch", before: ["git branch port-tips", FAST, SAVED] },
    { slug: "rescue", scene: "branch", before: [FAST, SAVED, PORT, 'git commit -am "Use port 9090"'] },
    { slug: "secret", scene: "branch" },
  ] },
  { title: "Deeper", pages: [
    { slug: "cherry-pick", scene: "branch", before: ["git branch port-tips", ...FASTER, PORT, 'git commit -am "Use port 9090"', "git switch port-tips"] },
    { slug: "clean-up-commits", own: true, before: [...FASTER, NODE, 'git commit -am "Name the Nod version"', "edit src/server.js|started|ready", 'git commit -am "Say ready"', "edit docs/setup.md|Node 22|Node 24", 'git commit -am "Oops, it is 24"', FIXUP] },
    { slug: "tags", own: true, before: [FAST, SAVED] },
    { slug: "bisect", own: true, before: [FAST, SAVED, PORT, 'git commit -am "Clean up the server"', NODE, 'git commit -am "Name the Node version"', "edit README.md|It logs every request.|It logs every request to a file.", 'git commit -am "Say where the log goes"', "edit src/server.js|started|ready", 'git commit -am "Say ready"'] },
    { slug: "blame", own: true, before: [FAST, SAVED] },
    { slug: "worktrees", own: true, before: [FAST] },
    { slug: "submodules", own: true },
    { slug: "hooks", own: true, before: [HOOK, FAST] },
    { slug: "large-files", own: true },
    { slug: "settings", own: true },
    { slug: "inside-git", own: true },
  ] },
  { title: "Look it up", pages: [
    { slug: "cheat-sheet" },
    { slug: "commands" },
    { slug: "errors" },
    { slug: "words" },
  ] },
];

export const PAGES = BOOK.flatMap((c) => c.pages);
export const pageOf = (lesson: string, step: string): Page | undefined => PAGES.find((p) => p.steps?.some(([l, s]) => l === lesson && s === step));
