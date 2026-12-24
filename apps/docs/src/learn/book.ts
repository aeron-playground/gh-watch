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
const FAST = "edit README.md|It starts in one second.|It starts in half a second.", SAVED = 'git commit -am "Say how fast it starts"';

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
    { slug: "history", before: ["git switch -c faster-start", FAST, SAVED, "git switch main", "edit src/server.js|8080|9090", 'git commit -am "Use port 9090"'] },
    { slug: "ignore" },
    { slug: "remove-and-rename", before: ["git config diff.renames true", "git config status.renames true"] }, // git's defaults, which the test project turns off
  ] },
];

export const PAGES = BOOK.flatMap((c) => c.pages);
export const pageOf = (lesson: string, step: string): Page | undefined => PAGES.find((p) => p.steps?.some(([l, s]) => l === lesson && s === step));
