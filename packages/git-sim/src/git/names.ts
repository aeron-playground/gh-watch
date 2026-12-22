// What a new branch may be called, and what it starts from. "git branch" and "git switch" share this.
import { fail, type Ctx } from "../cli.ts";
import { branchNameProblem, refInTheWay } from "../refs.ts";
import { remoteOfLabel } from "../track.ts";

export const refOf = (name: string) => "refs/heads/" + name;

// Stops with git's words, or the simulator's, when a new branch cannot have this name.
export function checkNewName(name: string): void {
  const problem = branchNameProblem(name);
  if (problem === "git") fail("branch.bad-name", 128, `fatal: '${name}' is not a valid branch name`);
  if (problem === "sim") {
    fail("sim.bad-branch-name", 2, `The simulator takes branch names made of letters, digits, dot, dash, underscore and slash. "${name}" has something else.`);
  }
}

export function checkNoClash(ctx: Ctx, name: string): void {
  const other = refInTheWay(ctx.repo, refOf(name));
  if (other) fail("branch.ref-clash", 128, `fatal: cannot lock ref '${refOf(name)}': '${other}' exists; cannot create '${refOf(name)}'`);
}

// The remote label a new branch starts from, which the branch then follows, as git sets it up.
export function startLabel(ctx: Ctx, start: string): string | null {
  for (const full of [start, `refs/remotes/${start}`]) if (remoteOfLabel(ctx.repo, full)) return full;
  return null;
}
