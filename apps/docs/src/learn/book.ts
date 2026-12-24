// The git book, page by page. The side menu, the links with the lessons and the tests all read this table.
import type { Scenario } from "@gh-watch/git-sim/start";
import { LUMEN, LUMEN_CLONED } from "./lessons/lumen.ts";

export interface Page {
  slug: string; // the first page has none
  start?: keyof typeof STARTS; // where the examples of the page begin, "alone" when missing
  before?: string[]; // what happened before the first example: commands, or "edit path|from|to"
  steps?: [lesson: string, step: string][]; // the lesson steps that practise it
}

// alone: the same project, before it has anything to do with GitHub.
export const STARTS = { alone: { ...LUMEN_CLONED, start: "laptop" }, github: LUMEN, cloned: LUMEN_CLONED } satisfies Record<string, Scenario>;

const first = (...steps: string[]) => steps.map((s): [string, string] => ["first-contribution", s]);
const conflicts = (...steps: string[]) => steps.map((s): [string, string] => ["conflicts", s]);
const FAST = "edit README.md|It starts in one second.|It starts in half a second.", SAVED = 'git commit -am "Say how fast it starts"', PORT = "edit src/server.js|8080|9090";
const NEWER = ["git switch main", "jonas src/server.js|8080|9090|Use port 9090", "git pull upstream main"]; // main has a commit from Jonas
const TIP = "jonas docs/ports.md||Use port 3000 when 8080 is taken.|Add a tip about ports";
const FASTER = ["git switch -c faster-start", FAST, SAVED];

export const BOOK: { title: string; pages: Page[] }[] = [
  { title: "Start", pages: [
    { slug: "" },
    { slug: "install" },
    { slug: "name-and-login", start: "github" },
    { slug: "first-project", start: "github" },
  ] },
  { title: "How git thinks", pages: [
    { slug: "commits" },
    { slug: "three-places", before: [FAST] },
    { slug: "branches", steps: first("branch", "cleanup") },
    { slug: "head" },
    { slug: "remotes", start: "cloned", steps: first("fork", "clone", "cd", "upstream") },
  ] },
  { title: "Every day", pages: [
    { slug: "status", start: "cloned", before: [FAST], steps: [...first("look"), ...conflicts("where")] },
    { slug: "add", before: [FAST], steps: [...first("typo", "stage"), ...conflicts("add", "add-2")] },
    { slug: "commit", before: [FAST], steps: [...first("commit", "review"), ...conflicts("save")] },
    { slug: "messages" },
    { slug: "diff", before: [FAST] },
    { slug: "history", before: [...FASTER, "git switch main", PORT, 'git commit -am "Use port 9090"'] },
    { slug: "ignore" },
    { slug: "remove-and-rename", before: ["git config diff.renames true", "git config status.renames true"] }, // git's defaults, which the test project turns off
  ] },
  { title: "Branches", pages: [
    { slug: "switch", start: "cloned", before: [...FASTER, "git switch main", "git push -q origin main:port-tips"] },
    { slug: "merge", before: [...FASTER, "git switch main"], steps: conflicts("merge") },
    { slug: "rebase", start: "cloned", before: [...FASTER, ...NEWER, "git switch faster-start"], steps: [...first("rebase"), ...conflicts("rebase")] },
    { slug: "merge-or-rebase", start: "cloned", before: [...FASTER, "git branch by-merge", "git switch -c by-rebase", ...NEWER] },
    { slug: "conflicts", start: "cloned", before: [...FASTER, "jonas README.md|It starts in one second.|It starts in one second on any laptop.|Say that it works on any laptop", "git fetch upstream"], steps: conflicts("choose", "continue", "abort", "once-more", "write") },
    { slug: "stash", before: [FAST] },
  ] },
  { title: "Work with others", pages: [
    { slug: "fetch-and-pull", start: "cloned", before: [TIP, "mira README.md|Made by the Lumen team.|Made by the Lumen team and its helpers.|Thank our helpers"], steps: [...first("fetch", "pull"), ...conflicts("faster", "again")] },
    { slug: "push", start: "cloned", before: FASTER, steps: [...first("push"), ...conflicts("push")] },
    { slug: "rejected", start: "cloned", before: [...FASTER, "git push -u origin faster-start"], steps: [...first("rejected", "lease"), ...conflicts("force")] },
    { slug: "pull-requests", steps: [...first("pr", "merged"), ...conflicts("open")] },
    { slug: "review", start: "cloned", before: ["git push -q upstream main:port-tips", TIP.replace("jonas ", "jonas lumen-dev/lumen:port-tips "), "git fetch -q upstream", "git push -q upstream upstream/port-tips:refs/pull/12/head", "git push -q upstream --delete port-tips", ...FASTER, "git push -u origin faster-start"], steps: first("push-again") },
    { slug: "keep-up", start: "cloned", before: [...FASTER, "git push -u origin faster-start", "mira README.md|It starts in one second.|It starts in half a second.|Say how fast it starts (#12)", TIP], steps: first("push-main") },
    { slug: "whole-way" },
  ] },
  { title: "Undo and rescue", pages: [
    { slug: "undo", before: [FAST, SAVED] },
    { slug: "restore", before: [FAST] },
    { slug: "amend", before: [FAST, SAVED] },
    { slug: "reset", before: [FAST, SAVED, PORT, 'git commit -am "Use port 9090"'] },
    { slug: "revert", before: [FAST, SAVED, PORT, 'git commit -am "Use port 9090"'] },
    { slug: "wrong-branch", before: ["git branch port-tips", FAST, SAVED] },
    { slug: "rescue", before: [FAST, SAVED, PORT, 'git commit -am "Use port 9090"'] },
    { slug: "secret" },
  ] },
];

export const PAGES = BOOK.flatMap((c) => c.pages);
export const pageOf = (lesson: string, step: string): Page | undefined => PAGES.find((p) => p.steps?.some(([l, s]) => l === lesson && s === step));
