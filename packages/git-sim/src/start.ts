// What a lesson page loads first: the world, the board's view, and the commands of the first steps.
import { TOP_GIT, parseLine } from "./cli.ts";
import { GH } from "./gh/index.ts";
import { GIT } from "./git/index.ts";
import { SHELL_COMMANDS } from "./shell.ts";

export { act, exec, parseLine } from "./cli.ts";
export type { Action, Event, Line, Result, Span, Tone } from "./cli.ts";
export { diffLines, splitLines } from "./difflines.ts";
export { GIT } from "./git/index.ts";
export { wouldConflict } from "./github.ts";
export { conflictBlocks, pickSide } from "./merge3.ts";
export type { Block } from "./merge3.ts";
export { filesAt, blobText, commitAt } from "./objects.ts";
export { laptopOf, slugOf, urlOf } from "./places.ts";
export { headId } from "./refs.ts";
export { isAncestor, mergeBases } from "./revs.ts";
export { view } from "./view.ts";
export type { PrView, RepoView, View } from "./view.ts";
export { ENGINE_VERSION, FORK, HOME, LAPTOP, ORIGINAL, WORK_DIR, createWorld, restore, snapshot } from "./world.ts";
export type { Repo, Scenario, World } from "./world.ts";

// Whether a line can run now. False means it needs later.ts, or that only the full tables can judge it.
export function loaded(line: string): boolean {
  if (Object.hasOwn(GH, "pr")) return true; // later.ts is here
  const parsed = parseLine(line);
  if ("err" in parsed) return false;
  return parsed.parts.every(({ words: [program, sub = ""] }) =>
    program === "git" ? Object.hasOwn(GIT, sub) || Object.hasOwn(TOP_GIT, sub)
      : program === "gh" ? Object.hasOwn(GH, sub)
        : program !== "help" && Object.hasOwn(SHELL_COMMANDS, program));
}
