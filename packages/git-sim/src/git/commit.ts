import { fail, parseArgs, type Ctx } from "../cli.ts";
import { EMPTY_TREE, commitAt, filesAt, flatten } from "../objects.ts";
import { headBranch, headId, indexTree, makeCommit, moveHead, short, statLines } from "../refs.ts";
import { cleanEdited, cleanMessage, dateText, firstLine, subjectOf } from "../text.ts";
import { endStopped, isPick, isRebase, reportOp } from "../ops.ts";
import { matchPaths } from "../paths.ts";
import { unmergedPaths } from "../trees.ts";
import { stage } from "./add.ts";
import { statusBody } from "./status.ts";

// What "git commit" adds when the cherry-pick it would finish changes nothing.
export const EMPTY_PICK = ["The previous cherry-pick is now empty, possibly due to conflict resolution.", "If you wish to commit it anyway, use:", "",
  "    git commit --allow-empty", "", "Otherwise, please use 'git cherry-pick --skip'"];

// The lines git prints after it made a commit.
export function commitSummary(ctx: Ctx, id: string, date: "auto" | "always" | "never" = "auto"): void {
  const store = ctx.world.objects;
  const c = commitAt(store, id);
  const branch = headBranch(ctx.repo);
  ctx.out(`[${branch ?? "detached HEAD"} ${short(store, id)}] ${subjectOf(c.message)}`);
  if (c.author.name !== c.committer.name || c.author.email !== c.committer.email) ctx.out(` Author: ${c.author.name} <${c.author.email}>`);
  if (date === "always" || (date === "auto" && c.author.time !== c.committer.time)) ctx.out(` Date: ${dateText(c.author.time)}`); // always after a pick, never after rebase --continue
  if (c.parents.length > 1) return; // git prints no file summary for a merge commit
  const from = c.parents.length ? filesAt(store, c.parents[0]) : {};
  for (const line of statLines(ctx, from, flatten(store, c.tree))) ctx.out(line);
}

// report is false when cherry-pick or revert --continue calls this and sends the op events itself.
export function commit(ctx: Ctx, argv: string[], report = true): number | void {
  const { opts, args, paths } = parseArgs(argv,
    { "-m": "value", "--message": "value", "-a": "flag", "--all": "flag", "--amend": "flag", "--no-edit": "flag", "--allow-empty": "flag" },
    { "--message": "-m", "--all": "-a" });
  const store = ctx.world.objects;
  const named = [...args, ...(paths ?? [])];
  if (named.length) {
    if (opts["-a"]) fail("commit.paths-with-all", 128, `fatal: paths '${named[0]} ...' with -a does not make sense`);
    if (ctx.work.op?.kind === "merge") fail("commit.partial-in-merge", 128, "fatal: cannot do a partial commit during a merge.");
    const known = [...new Set([...Object.keys(ctx.work.index), ...Object.keys(filesAt(store, headId(ctx.repo)))])];
    const lost = named.filter((spec) => !matchPaths(spec, known).length); // a message without quotes ends up here
    if (lost.length) fail("commit.no-match", 1, ...lost.map((spec) => `error: pathspec '${spec}' did not match any file(s) known to git`));
    fail("sim.not-supported", 2, 'The simulator commits everything that is staged. Stage the files you want with "git add", then commit without file names.');
  }
  const amend = opts["--amend"] === true;
  const op = ctx.work.op;
  const merging = op !== undefined && op.kind === "merge";
  // A stopped cherry-pick keeps its author. A stopped revert is a plain commit to git.
  const stopped = isPick(op) ? op.stopped : undefined;
  const picking = stopped !== undefined && stopped.kind === "cherry-pick";
  if (amend && merging) fail("commit.amend-in-merge", 128, "fatal: You are in the middle of a merge -- cannot amend.");
  if (amend && picking) fail("commit.amend-in-pick", 128, "fatal: You are in the middle of a cherry-pick -- cannot amend.");
  const before = JSON.stringify(ctx.work.index);
  // Real git stages into a spare index for -a, so a commit that stops here leaves the index alone.
  const giveUp = (code: "commit.nothing" | "commit.amend-empty" | "pick.empty") => { ctx.work.index = JSON.parse(before); return ctx.stop(code, 1); };
  if (opts["-a"]) for (const path of Object.keys(ctx.work.index)) stage(ctx, path);

  const unmerged = unmergedPaths(ctx);
  if (unmerged.length) {
    for (const p of unmerged) ctx.out(`U\t${p}`);
    ctx.err("error: Committing is not possible because you have unmerged files.");
    ctx.err("fatal: Exiting because of an unresolved conflict.");
    return ctx.stop("commit.unmerged", 128);
  }
  const head = headId(ctx.repo);
  const old = commitAt(store, head);
  const tree = indexTree(ctx);
  const parents = amend ? old.parents : merging ? [head, String(op.theirs)] : [head];
  // A merge may be finished even when it changed no file.
  if (!amend && !merging && !opts["--allow-empty"] && tree === old.tree) {
    statusBody(ctx, false, false);
    if (picking) for (const l of EMPTY_PICK) ctx.err(l);
    return giveUp(picking ? "pick.empty" : "commit.nothing");
  }
  if (amend && !opts["--allow-empty"] && parents.length < 2 && tree === (parents.length ? commitAt(store, parents[0]).tree : EMPTY_TREE)) {
    statusBody(ctx, true, false);
    ctx.err("You asked to amend the most recent commit, but doing so would make");
    ctx.err("it empty. You can repeat your command with --allow-empty, or you can");
    ctx.err('remove the commit entirely with "git reset HEAD^".');
    return giveUp("commit.amend-empty");
  }

  let raw: string;
  const given = opts["-m"];
  if (Array.isArray(given)) raw = given.join("\n\n");
  else if (amend && opts["--no-edit"]) raw = old.message;
  // Real git opens the editor with the merge message ready. Saving it as it is drops the # lines.
  else if (merging) raw = opts["--no-edit"] ? String(op.message) : cleanEdited(String(op.message));
  else if (stopped) raw = opts["--no-edit"] ? stopped.message : cleanEdited(stopped.message);
  else if (isRebase(op) && op.message !== undefined) raw = opts["--no-edit"] ? op.message : cleanEdited(op.message);
  else if (opts["--no-edit"]) raw = "";
  else fail("sim.no-editor", 2, 'Real git would open a text editor here. In this simulator, give the message with -m "your message".');
  const message = cleanMessage(raw);
  if (!message) fail("commit.empty-message", 1, "Aborting commit due to empty commit message.");

  const author = amend ? old.author : picking ? commitAt(store, stopped!.id).author : undefined;
  const id = makeCommit(ctx, { tree, parents, message, author });
  moveHead(ctx, id, `${amend ? "commit (amend)" : merging ? "commit (merge)" : picking ? "commit (cherry-pick)" : "commit"}: ${firstLine(message)}`);
  if (amend) ctx.emit({ type: "copy", repo: ctx.name, pairs: [[head, id]] });
  if (merging) {
    delete ctx.work.op;
    ctx.emit({ type: "merge", repo: ctx.name, id: String(op.theirs), fast: false });
    ctx.emit({ type: "op", repo: ctx.name, kind: "merge", state: "done" });
  }
  if (stopped) {
    const before = op!.kind;
    endStopped(ctx);
    if (picking) ctx.emit({ type: "copy", repo: ctx.name, pairs: [[stopped.id, id]] });
    if (report) reportOp(ctx, before, "done");
  }
  if (isRebase(op)) delete op.message; // git removes MERGE_MSG after any commit
  commitSummary(ctx, id, picking ? "always" : "auto");
}
