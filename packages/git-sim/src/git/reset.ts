import { fail, parseArgs, type Ctx } from "../cli.ts";
import { blobText, byteOrder, commitAt, filesAt } from "../objects.ts";
import { matchPaths } from "../paths.ts";
import { endStopped, isPick, isRebase, reportOp } from "../ops.ts";
import { headId, moveHead, short } from "../refs.ts";
import { revThenPaths } from "../revs.ts";
import { subjectOf } from "../text.ts";
import { moveFiles, unmergedPaths } from "../trees.ts";

// Tracked files whose working copy differs from the index, as git lists them: "M\tREADME.md".
export function unstagedList(ctx: Ctx): string[] {
  const { files, index } = ctx.work;
  const out: string[] = [];
  for (const p of Object.keys(index).sort(byteOrder)) {
    const id = index[p].id;
    if (!id) out.push(`U\t${p}`);
    else if (!Object.hasOwn(files, p)) out.push(`D\t${p}`);
    else if (files[p] !== blobText(ctx.world.objects, id)) out.push(`M\t${p}`);
  }
  return out;
}

function sayUnstaged(ctx: Ctx, quiet: boolean): void {
  const list = unstagedList(ctx);
  if (quiet || !list.length) return;
  ctx.out("Unstaged changes after reset:");
  for (const l of list) ctx.out(l);
}

export function reset(ctx: Ctx, argv: string[]): void {
  const a = parseArgs(argv, { "--soft": "flag", "--mixed": "flag", "--hard": "flag", "-q": "flag", "--quiet": "flag" }, { "--quiet": "-q" });
  // When several modes are given, the last one wins.
  let mode: "soft" | "mixed" | "hard" | undefined;
  for (const word of argv) {
    if (word === "--") break;
    if (word === "--soft" || word === "--mixed" || word === "--hard") mode = word.slice(2) as "soft" | "mixed" | "hard";
  }
  const quiet = a.opts["-q"] === true;
  const store = ctx.world.objects;
  const { rev, id, files } = revThenPaths(ctx, a.args, a.paths);
  const target = id ?? headId(ctx.repo);

  if (files.length) {
    if (mode === "hard" || mode === "soft") fail("reset.paths-with-mode", 128, `fatal: Cannot do ${mode} reset with paths.`);
    if (mode === "mixed") ctx.err("warning: --mixed with paths is deprecated; use 'git reset -- <paths>' instead.");
    const tree = filesAt(store, target);
    const known = [...new Set([...Object.keys(tree), ...Object.keys(ctx.work.index)])];
    for (const p of new Set(files.flatMap((f) => matchPaths(f, known)))) {
      if (Object.hasOwn(tree, p)) ctx.work.index[p] = { id: tree[p] };
      else delete ctx.work.index[p];
    }
    sayUnstaged(ctx, quiet);
    return;
  }

  const op = ctx.work.op;
  if (mode === "soft" && ((op && op.kind === "merge") || unmergedPaths(ctx).length)) fail("reset.in-merge", 128, "fatal: Cannot do a soft reset in the middle of a merge.");
  // Git forgets a merge and a stopped pick when it resets. A waiting run of picks and a rebase stay.
  if (op && op.kind === "merge") {
    delete ctx.work.op;
    ctx.emit({ type: "op", repo: ctx.name, kind: op.kind, state: mode === "hard" ? "abort" : "quit" });
  } else if (isPick(op)) {
    endStopped(ctx);
    reportOp(ctx, op.kind, mode === "hard" ? "abort" : "quit");
  } else if (isRebase(op)) delete op.message;
  const old = headId(ctx.repo);
  if (mode === "hard") moveFiles(ctx, old, target, "force");
  else if (mode !== "soft") {
    const tree = filesAt(store, target);
    ctx.work.index = {};
    for (const p of Object.keys(tree)) ctx.work.index[p] = { id: tree[p] };
  }
  moveHead(ctx, target, `reset: moving to ${rev ?? "HEAD"}`);
  if (mode === "hard") { if (!quiet) ctx.out(`HEAD is now at ${short(store, target)} ${subjectOf(commitAt(store, target).message)}`); }
  else if (mode !== "soft") sayUnstaged(ctx, quiet);
}
