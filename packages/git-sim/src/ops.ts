import type { Ctx } from "./cli.ts";
import type { Op, OpKind } from "./world.ts";

export type PickKind = "cherry-pick" | "revert";
// A run of several picks, like git's .git/sequencer folder.
export interface Seq {
  kind: PickKind;
  todo: string[]; // the pick that stopped comes first
  orig: string; // where HEAD was before the run
  safety: string; // HEAD after the last try, so --abort can tell if you moved it
}
// A cherry-pick or revert in progress.
export interface PickOp extends Op {
  kind: PickKind;
  stopped?: { id: string; kind: PickKind; message: string }; // like CHERRY_PICK_HEAD, with git's ready message
  seq?: Seq;
}

export const isPick = (op: Op | undefined): op is PickOp => op !== undefined && (op.kind === "cherry-pick" || op.kind === "revert");

// A rebase in progress, like git's .git/rebase-merge folder.
export interface RebaseOp extends Op {
  kind: "rebase";
  branch: string | null; // the branch being moved, as refs/heads/<name>, or null on a detached HEAD
  orig: string; // where HEAD was before the rebase
  onto: string; // the commit the copies go on
  done: string[]; // commits already picked, the one that stopped last
  todo: string[]; // commits still to pick
  stopped?: string; // the commit whose pick stopped, for its message and author
  message?: string; // like git's MERGE_MSG, gone after a commit, a reset or a checkout
}

export const isRebase = (op: Op | undefined): op is RebaseOp => op !== undefined && op.kind === "rebase";

// Stores a pick state, or removes it when nothing is left. The stopped pick sets the kind first.
export function savePick(ctx: Ctx, op: PickOp): void {
  if (!op.stopped && !op.seq) {
    if (ctx.work.op === op) delete ctx.work.op;
    return;
  }
  op.kind = op.stopped ? op.stopped.kind : op.seq!.kind;
  ctx.work.op = op;
}

// Forgets the stopped pick after a commit, reset or checkout, and returns its kind.
export function endStopped(ctx: Ctx): PickKind | null {
  const op = ctx.work.op;
  if (!isPick(op) || !op.stopped) return null;
  const kind = op.stopped.kind;
  delete op.stopped;
  if (op.seq && op.seq.todo.length <= 1) delete op.seq; // the run goes too when this was its last pick
  savePick(ctx, op);
  return kind;
}

// Sends the op events when a command started, ended or changed the operation in progress.
export function reportOp(ctx: Ctx, before: OpKind | undefined, ending: "done" | "abort" | "quit"): void {
  const after = ctx.work.op?.kind;
  if (before === after) return;
  if (before) ctx.emit({ type: "op", repo: ctx.name, kind: before, state: ending });
  if (after) ctx.emit({ type: "op", repo: ctx.name, kind: after, state: "start" });
}
