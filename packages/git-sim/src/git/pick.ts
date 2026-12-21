import { fail, parseArgs, type Ctx } from "../cli.ts";
import { hunkText, splitLines } from "../difflines.ts";
import type { ErrCode } from "../errors.ts";
import { blobText, byteOrder, commitAt, filesAt } from "../objects.ts";
import { endStopped, isPick, reportOp, savePick, type PickKind, type PickOp } from "../ops.ts";
import { headId, indexTree, makeCommit, moveHead, short } from "../refs.ts";
import { find } from "../revs.ts";
import { sha1 } from "../sha1.ts";
import { firstLine } from "../text.ts";
import { blockedLines, mergeInto, stagedPaths, undoStaged, unmergedPaths } from "../trees.ts";
import { EMPTY_PICK, commit, commitSummary } from "./commit.ts";
import { statusBody } from "./status.ts";

// What one pick did: made a commit, stopped half way, or failed before it changed anything.
type Step = { done: string } | { stop: "conflict" | "empty" } | { error: ErrCode; lines: string[] };

const MODES = ["--continue", "--skip", "--abort", "--quit"];

// The subject git uses in labels and messages: the first line that is not empty.
const subjectLine = (message: string) => message.split("\n").find((l) => l.trim() !== "") ?? "";

// Git's message for a revert. Reverting a revert says "Reapply" instead.
function revertMessage(id: string, subject: string): string {
  const inner = subject.startsWith('Revert "') ? subject.slice(8) : null;
  const title = inner !== null && !inner.startsWith('Revert "') ? `Reapply "${inner}` : `Revert "${subject}"`;
  return `${title}\n\nThis reverts commit ${id}.\n`;
}

// Git refuses a pick while something is staged, and says so in one of two ways.
function dirty(ctx: Ctx, kind: PickKind): Step {
  if (unmergedPaths(ctx).length) return { error: "pick.unmerged", lines: [`error: ${kind === "revert" ? "Reverting" : "Cherry-picking"} is not possible because you have unmerged files.`] };
  return { error: "pick.dirty", lines: [`error: your local changes would be overwritten by ${kind}.`] };
}

// One pick or revert of one commit, as git's do_pick_commit does it.
function pickOne(ctx: Ctx, kind: PickKind, id: string): Step {
  const store = ctx.world.objects;
  const head = headId(ctx.repo);
  if (stagedPaths(ctx, head).length) return dirty(ctx, kind);
  const c = commitAt(store, id);
  if (c.parents.length > 1) return { error: "pick.merge-commit", lines: [`error: commit ${id} is a merge but no -m option was given.`] };
  // Git notes where HEAD is after every try, so --abort can tell if you moved it since.
  const touch = () => { const op = ctx.work.op; if (isPick(op) && op.seq) op.seq.safety = headId(ctx.repo); };
  const parent = c.parents[0] ?? null;
  const subject = subjectLine(c.message);
  const label = `${short(store, id)} (${subject})`;
  // A pick applies the change from the parent to the commit. A revert applies it backwards.
  const r = kind === "revert"
    ? mergeInto(ctx, id, head, parent, { ours: "HEAD", theirs: `parent of ${label}` })
    : mergeInto(ctx, parent, head, id, { ours: "HEAD", theirs: label });
  if ("blocked" in r) { touch(); return { error: "pick.blocked", lines: blockedLines(r.blocked, "merge", "merge") }; }
  for (const l of r.said) ctx.out(l);
  const message = kind === "revert" ? revertMessage(id, subject) : c.message;
  const op: PickOp = isPick(ctx.work.op) ? ctx.work.op : { kind };
  if (r.conflicts.length) {
    ctx.err(`error: could not ${kind === "revert" ? "revert" : "apply"} ${short(store, id)}... ${subject}`);
    ctx.emit({ type: "conflict", repo: ctx.name, paths: r.conflicts });
    op.stopped = { id, kind, message: `${message}\n# Conflicts:\n${r.conflicts.map((p) => `#\t${p}\n`).join("")}` };
    savePick(ctx, op);
    touch();
    return { stop: "conflict" };
  }
  // A clean pick holds CHERRY_PICK_HEAD until its commit is made. A clean revert holds nothing.
  if (kind === "cherry-pick") { op.stopped = { id, kind, message }; savePick(ctx, op); }
  const tree = indexTree(ctx);
  if (tree === commitAt(store, head).tree) {
    // Git hands this to "git commit", which finds nothing to commit.
    statusBody(ctx, false, false);
    if (kind === "cherry-pick") for (const l of EMPTY_PICK) ctx.err(l);
    touch();
    return { stop: "empty" };
  }
  const made = makeCommit(ctx, { tree, parents: [head], message, author: kind === "cherry-pick" ? c.author : undefined });
  moveHead(ctx, made, `${kind}: ${firstLine(message)}`);
  if (isPick(ctx.work.op)) { delete op.stopped; savePick(ctx, op); }
  commitSummary(ctx, made, "always");
  if (kind === "cherry-pick") ctx.emit({ type: "copy", repo: ctx.name, pairs: [[id, made]] });
  touch();
  return { done: made };
}

// Runs the waiting picks of a run until one stops or none is left.
function runSeq(ctx: Ctx, kind: PickKind): number | void {
  for (;;) {
    const op = ctx.work.op;
    if (!isPick(op) || !op.seq) return;
    if (!op.seq.todo.length) { delete op.seq; savePick(ctx, op); return; }
    const step = pickOne(ctx, op.seq.kind, op.seq.todo[0]);
    // Earlier picks stay. The one that failed stays first on the list.
    if ("error" in step) { for (const l of step.lines) ctx.err(l); ctx.err(`fatal: ${kind} failed`); return ctx.stop(step.error, 128); }
    if ("stop" in step) return ctx.stop(step.stop === "conflict" ? "pick.conflict" : "pick.empty", 1);
    op.seq.todo.shift();
  }
}

// What "git reset --merge <commit>" does for --abort and --skip.
function resetMerge(ctx: Ctx, to: string, kind: PickKind, skipping = false): void {
  const problem = undoStaged(ctx, to);
  if (problem) { // a file would lose work, so git refuses
    const lines = [problem, `fatal: Could not reset index file to revision '${to}'.`];
    if (skipping) lines.push("error: failed to skip the commit");
    fail("pick.undo-blocked", 128, ...lines, `fatal: ${kind} failed`);
  }
  moveHead(ctx, to, `reset: moving to ${to}`);
  endStopped(ctx);
}

function goOn(ctx: Ctx, kind: PickKind): number | void {
  const op = ctx.work.op;
  const p = isPick(op) ? op : null;
  if (!p || !p.seq) {
    if (!p || !p.stopped) fail("pick.none", 128, "error: no cherry-pick or revert in progress", `fatal: ${kind} failed`);
    return commit(ctx, [], false);
  }
  if (p.seq.kind !== kind) fail("pick.wrong-kind", 128, `error: cannot ${kind === "revert" ? "revert during a cherry-pick" : "cherry-pick during a revert"}.`, `fatal: ${kind} failed`);
  if (p.stopped) {
    const code = commit(ctx, [], false);
    if (code) return code;
  } else if (stagedPaths(ctx, headId(ctx.repo)).length) {
    const d = dirty(ctx, kind) as { error: ErrCode; lines: string[] };
    fail(d.error, 128, ...d.lines, `fatal: ${kind} failed`);
  }
  // Git goes on after the first pick on the list, whether it was committed or not.
  const now = ctx.work.op;
  if (!isPick(now) || !now.seq) return;
  now.seq.todo.shift();
  return runSeq(ctx, kind);
}

function skip(ctx: Ctx, kind: PickKind): number | void {
  const op = ctx.work.op;
  const p = isPick(op) ? op : null;
  const head = headId(ctx.repo);
  if (!p || !p.stopped || p.stopped.kind !== kind) {
    if (!p || !p.seq || p.seq.kind !== kind) fail("pick.none", 128, `error: no ${kind} in progress`, `fatal: ${kind} failed`);
    // HEAD moved since the run stopped, so the pick was probably committed by hand.
    if (p.seq.safety !== head) fail("pick.nothing-to-skip", 128, "error: there is nothing to skip", `fatal: ${kind} failed`);
  }
  resetMerge(ctx, head, kind, true);
  const now = ctx.work.op;
  if (!isPick(now) || !now.seq) return;
  if (now.seq.kind !== kind) { // the stopped pick stays put away, as in git
    ctx.err(`error: cannot ${kind === "revert" ? "revert during a cherry-pick" : "cherry-pick during a revert"}.`);
    ctx.err(`fatal: ${kind} failed`);
    return ctx.stop("pick.wrong-kind", 128);
  }
  return goOn(ctx, kind);
}

function abort(ctx: Ctx, kind: PickKind): void {
  const op = ctx.work.op;
  const p = isPick(op) ? op : null;
  const head = headId(ctx.repo);
  if (!p || !p.seq) {
    if (!p || !p.stopped) fail("pick.none", 128, "error: no cherry-pick or revert in progress", `fatal: ${kind} failed`);
    resetMerge(ctx, head, kind);
    return;
  }
  const seq = p.seq;
  if (seq.safety !== head) ctx.err("warning: You seem to have moved HEAD. Not rewinding, check your HEAD!");
  else resetMerge(ctx, seq.orig, kind);
  const now = ctx.work.op;
  if (isPick(now)) { delete now.seq; savePick(ctx, now); }
}

function run(ctx: Ctx, argv: string[], kind: PickKind): number | void {
  const a = parseArgs(argv, { "--continue": "flag", "--skip": "flag", "--abort": "flag", "--quit": "flag", "--no-edit": "flag" });
  const cut = argv.indexOf("--");
  const modes = [...new Set((cut < 0 ? argv : argv.slice(0, cut)).filter((w) => MODES.includes(w)))];
  if (modes.length > 1) fail("pick.bad-options", 129, `error: options '${modes[1]}' and '${modes[0]}' cannot be used together`);
  const words = [...a.args, ...(a.paths ?? [])];
  const before = ctx.work.op?.kind;
  const mode = modes[0];
  if (mode) {
    if (words.length) fail("sim.not-supported", 2, `"git ${kind} ${mode}" takes nothing else. Type only: git ${kind} ${mode}`);
    let code: number | void = undefined;
    if (mode === "--continue") code = goOn(ctx, kind);
    else if (mode === "--skip") code = skip(ctx, kind);
    else if (mode === "--abort") abort(ctx, kind);
    // --quit forgets the operation and keeps the files. Like git, it also forgets a merge.
    else if (ctx.work.op && ctx.work.op.kind !== "rebase") delete ctx.work.op;
    reportOp(ctx, before, mode === "--abort" ? "abort" : mode === "--quit" ? "quit" : "done");
    return code;
  }

  if (!words.length) fail("sim.not-supported", 2, `Name the commit to ${kind === "revert" ? "undo" : "copy"}: git ${kind} <commit>`);
  const ids: string[] = [];
  for (const word of words) {
    if (word.includes("..")) fail("sim.not-supported", 2, `The simulator takes single commits here, not a range like a..b. Name each one: git ${kind} <commit> <commit>`);
    if (word === "-") fail("sim.not-supported", 2, `The simulator does not know "-" here. Name the branch or commit.`);
    const found = find(ctx, word);
    if (!("id" in found)) fail("git.bad-revision", 128, `fatal: bad revision '${word}'`);
    // Git picks each commit once, even when it is named twice.
    if (!ids.includes(found.id)) ids.push(found.id);
  }
  const op = ctx.work.op;
  const unmerged = unmergedPaths(ctx).length > 0;
  if (op && op.kind === "merge" && !unmerged) fail("sim.not-supported", 2, "Finish the merge first: git commit, or git merge --abort.");
  const many = words.length > 1;
  if (many && isPick(op) && op.seq) fail("pick.in-progress", 128, `error: ${op.seq.kind} is already in progress`, `fatal: ${kind} failed`);
  // Git would start a waiting run here and then stop, so a second operation would be open.
  if (many && unmerged) fail("sim.not-supported", 2, `The simulator cannot start a ${kind} of several commits while files are in conflict. Solve the conflict first.`);
  if (unmerged) fail("pick.unmerged", 128, ...(dirty(ctx, kind) as { lines: string[] }).lines, `fatal: ${kind} failed`);
  if (op && op.kind === "rebase") fail("sim.not-supported", 2, `The simulator cannot ${kind} in the middle of a rebase. Finish it first: git rebase --continue, or git rebase --abort.`);

  const waiting = isPick(op) && op.stopped && op.stopped.kind !== kind ? op.stopped.kind : null, start = headId(ctx.repo);
  let code: number | void = undefined;
  if (words.length === 1) {
    // One commit is a single pick. Like git, it does not touch a run that is waiting.
    const step = pickOne(ctx, kind, ids[0]);
    if ("error" in step) fail(step.error, 128, ...step.lines, `fatal: ${kind} failed`);
    if ("stop" in step) code = ctx.stop(step.stop === "conflict" ? "pick.conflict" : "pick.empty", 1);
  } else {
    const head = headId(ctx.repo);
    const p: PickOp = isPick(op) ? op : { kind };
    p.seq = { kind, todo: ids, orig: head, safety: head };
    savePick(ctx, p);
    code = runSeq(ctx, kind);
  }
  // Git would keep the waiting pick open next to this stopped one, so two operations would be open.
  const now = ctx.work.op;
  if (waiting && isPick(now) && now.stopped?.kind === kind && headId(ctx.repo) === start) {
    fail("sim.not-supported", 2, `The simulator cannot stop this ${kind} while a ${waiting} is waiting. Finish it first: git ${waiting} --continue, --skip or --abort.`);
  }
  reportOp(ctx, before, "done");
  return code;
}

export const cherryPick = (ctx: Ctx, argv: string[]) => run(ctx, argv, "cherry-pick");
export const revert = (ctx: Ctx, argv: string[]) => run(ctx, argv, "revert");

// An id for the change a commit makes, without line numbers or spaces. Same change, same key.
export function patchKey(ctx: Ctx, id: string): string {
  const store = ctx.world.objects;
  const c = commitAt(store, id);
  const from = c.parents.length ? filesAt(store, c.parents[0]) : {};
  const to = filesAt(store, id);
  const own = (o: Readonly<Record<string, string>>, k: string) => (Object.hasOwn(o, k) ? o[k] : undefined);
  const parts: string[] = [];
  for (const p of [...new Set([...Object.keys(from), ...Object.keys(to)])].sort(byteOrder)) {
    const a = own(from, p), b = own(to, p);
    if (a === b) continue;
    parts.push(`${a === undefined ? "new" : b === undefined ? "gone" : "file"} ${p}`);
    const lines = hunkText(splitLines(a ? blobText(store, a) : ""), splitLines(b ? blobText(store, b) : ""));
    for (const l of lines) if (!l.startsWith("@@")) parts.push(l.replace(/\s+/g, ""));
  }
  return sha1(new TextEncoder().encode(parts.join("\n")));
}
