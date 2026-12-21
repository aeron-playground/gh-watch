import { fail, parseArgs, type Ctx } from "../cli.ts";
import type { ErrCode } from "../errors.ts";
import { commitAt, filesAt, putBlob, putTree } from "../objects.ts";
import { headBranch, headId, indexTree, makeCommit, short } from "../refs.ts";
import { find } from "../revs.ts";
import { changes } from "../status.ts";
import { firstLine, subjectOf } from "../text.ts";
import { blockedLines, mergeFiles, unmergedPaths } from "../trees.ts";
import { reset } from "./reset.ts";
import { statusBody } from "./status.ts";

const KEPT = "The stash entry is kept in case you need it again.";

// Git cannot save or bring back a stash while a file is in conflict.
function unmerged(ctx: Ctx): boolean {
  const list = unmergedPaths(ctx);
  for (const p of list) ctx.out(`${p}: needs merge`);
  return list.length > 0;
}

// Saves two commits, I for the index and W for the tracked files, then resets the files to HEAD.
function push(ctx: Ctx, message: string | undefined, typed: boolean): number | void {
  if (unmerged(ctx)) {
    ctx.err("error: could not write index");
    return typed ? ctx.stop("stash.push-unmerged", 128) : ctx.stop("stash.unmerged", 1); // git exits 128 only when "push" is typed
  }
  if (!changes(ctx.world, ctx.name).some((c) => c.x !== "?")) { ctx.out("No local changes to save"); return; }
  const store = ctx.world.objects;
  const head = headId(ctx.repo);
  const where = `${headBranch(ctx.repo) ?? "(no branch)"}: ${short(store, head)} ${subjectOf(commitAt(store, head).message)}`;
  const i = makeCommit(ctx, { tree: indexTree(ctx), parents: [head], message: `index on ${where}\n` });
  const tracked: Record<string, string> = {};
  const inHead = filesAt(store, head);
  for (const p of new Set([...Object.keys(ctx.work.index), ...Object.keys(inHead)])) {
    if (Object.hasOwn(ctx.work.files, p)) tracked[p] = putBlob(store, ctx.work.files[p]); // even when only HEAD has it
    else if (!Object.hasOwn(inHead, p)) tracked[p] = ctx.work.index[p].id!; // git keeps a new file that left the folder as staged
  }
  const title = message === undefined ? `WIP on ${where}` : `On ${headBranch(ctx.repo) ?? "(no branch)"}: ${message}`;
  const w = makeCommit(ctx, { tree: putTree(store, tracked), parents: [head, i], message: title }); // no final newline, as in git
  ctx.work.stash.unshift(w);
  reset(ctx, ["--hard", "-q"]);
  ctx.out(`Saved working directory and index state ${title}`);
  ctx.emit({ type: "stash", repo: ctx.name, dir: "save", id: w });
}

// The entry a word names: nothing, n, stash@{n} or refs/stash@{n}. `name` is how git prints it.
function pick(ctx: Ctx, words: string[]): { n: number; name: string; id: string } {
  if (words.length > 1) fail("sim.not-supported", 2, "Name one stash entry, like stash@{1}.");
  const list = ctx.work.stash;
  const word = words[0];
  if (word === undefined) {
    if (!list.length) fail("stash.none", 128, "No stash entries found.");
    return { n: 0, name: "refs/stash@{0}", id: list[0] };
  }
  const name = /^\d+$/.test(word) ? `refs/stash@{${word}}` : word;
  const m = /^(?:refs\/)?stash@\{(\d+)\}$/.exec(name);
  if (m && Number(m[1]) < list.length) return { n: Number(m[1]), name, id: list[Number(m[1])] };
  if (m || !("id" in find(ctx, word))) fail("stash.bad-ref", 128, `error: ${name} is not a valid reference`);
  return fail("sim.not-supported", 2, "Name a stash entry by its number, like stash@{1} or 1.");
}

// Merges a stash into the files. Changes that were not staged before come back unstaged.
function bringBack(ctx: Ctx, id: string, pop: boolean): { code: ErrCode; exit: number } | null {
  if (unmerged(ctx)) {
    if (pop) ctx.out(KEPT);
    ctx.err("error: could not write index");
    return { code: "stash.apply-unmerged", exit: 128 };
  }
  const store = ctx.world.objects;
  const base = commitAt(store, id).parents[0];
  const before: Record<string, string> = {};
  for (const [p, e] of Object.entries(ctx.work.index)) before[p] = e.id!;
  const ours = indexTree(ctx) === commitAt(store, base).tree ? "Version stash was based on" : "Updated upstream";
  if (commitAt(store, id).tree === commitAt(store, base).tree) ctx.out("Already up to date."); // git skips a merge that brings nothing
  const r = mergeFiles(ctx, filesAt(store, base), before, filesAt(store, id), { ours, theirs: "Stashed changes" });
  if ("blocked" in r) {
    for (const l of blockedLines(r.blocked, "merge", "merge")) ctx.err(l);
    statusBody(ctx);
    if (pop) ctx.out(KEPT);
    return { code: "stash.blocked", exit: 128 };
  }
  for (const l of r.said) ctx.out(l);
  ctx.emit({ type: "stash", repo: ctx.name, dir: "back", id });
  if (r.conflicts.length) {
    ctx.emit({ type: "conflict", repo: ctx.name, paths: r.conflicts });
    statusBody(ctx);
    if (pop) ctx.out(KEPT);
    return { code: "stash.conflict", exit: 1 };
  }
  // Git keeps new files staged and puts every other index entry back as it was.
  for (const p of Object.keys(ctx.work.index)) if (Object.hasOwn(before, p)) ctx.work.index[p] = { id: before[p] };
  for (const p of Object.keys(before)) if (!Object.hasOwn(ctx.work.index, p)) ctx.work.index[p] = { id: before[p] };
  statusBody(ctx);
  return null;
}

function drop(ctx: Ctx, e: { n: number; name: string; id: string }): void {
  ctx.work.stash.splice(e.n, 1);
  ctx.out(`Dropped ${e.name} (${e.id})`);
}

export function stash(ctx: Ctx, argv: string[]): number | void {
  const implied = argv.length === 0 || argv[0].startsWith("-");
  const sub = implied ? "push" : argv[0];
  const rest = implied ? argv : argv.slice(1);
  if (sub === "push") {
    const a = parseArgs(rest, { "-m": "value", "--message": "value" }, { "--message": "-m" });
    if (a.args.length || a.paths) fail("sim.not-supported", 2, "The simulator stashes all your changes at once, not single files.");
    const m = a.opts["-m"];
    return push(ctx, Array.isArray(m) ? m[m.length - 1] : undefined, !implied);
  }
  if (sub === "list") {
    parseArgs(rest, {});
    ctx.work.stash.forEach((id, n) => ctx.out(`stash@{${n}}: ${firstLine(commitAt(ctx.world.objects, id).message)}`));
    return;
  }
  if (sub === "apply" || sub === "pop" || sub === "drop") {
    const e = pick(ctx, parseArgs(rest, {}).args);
    if (sub === "drop") return drop(ctx, e);
    const problem = bringBack(ctx, e.id, sub === "pop");
    if (problem) return ctx.stop(problem.code, problem.exit);
    if (sub === "pop") drop(ctx, e);
    return;
  }
  fail("sim.not-supported", 2, `The simulator has git stash, push, list, apply, pop and drop. It does not have "git stash ${sub}".`);
}
