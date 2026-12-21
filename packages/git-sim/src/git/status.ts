import { fail, parseArgs, type Ctx, type Span } from "../cli.ts";
import { commitAt } from "../objects.ts";
import { isPick, isRebase, type PickOp, type RebaseOp } from "../ops.ts";
import { detachedFrom, headBranch, short } from "../refs.ts";
import { changes, type Change } from "../status.ts";
import { subjectOf } from "../text.ts";
import { shortLabel, trackingCounts, trackingLines, trackOf } from "../track.ts";

const LABEL: Record<string, string> = { M: "modified:   ", A: "new file:   ", D: "deleted:    " };
// How git names a path in conflict, by its two status letters.
const CLASH: Record<string, string> = {
  UU: "both modified:   ", AA: "both added:      ", DD: "both deleted:    ", UD: "deleted by them: ", DU: "deleted by us:   ", AU: "added by us:     ", UA: "added by them:   ",
};

function shortLine(c: Change): Span[] {
  if (c.x === "?" || c.unmerged) return [{ text: c.x + c.y, tone: "removed" }, { text: " " + c.path }];
  const spans: Span[] = [];
  let plain = "";
  const flush = () => { if (plain) spans.push({ text: plain }); plain = ""; };
  if (c.x === " ") plain += " "; else spans.push({ text: c.x, tone: "added" });
  if (c.y === " ") plain += " "; else { flush(); spans.push({ text: c.y, tone: "removed" }); }
  plain += " " + c.path;
  flush();
  return spans;
}

// The first line of the long status: where HEAD is.
export function whereLine(ctx: Ctx): string {
  const branch = headBranch(ctx.repo);
  if (branch) return `On branch ${branch}`;
  const op = ctx.work.op;
  if (isRebase(op)) return `interactive rebase in progress; onto ${short(ctx.world.objects, op.onto)}`;
  const d = detachedFrom(ctx);
  return `HEAD detached ${d.at ? "at" : "from"} ${d.name}`;
}

// The lines git adds below the first one while a rebase is in progress.
function rebaseHeader(ctx: Ctx, op: RebaseOp, unmerged: boolean): void {
  const store = ctx.world.objects;
  const line = (id: string) => `   pick ${short(store, id)} # ${subjectOf(commitAt(store, id).message)}`;
  const done = op.done.length, left = op.todo.length;
  if (!done) ctx.out("No commands done.");
  else {
    ctx.out(done === 1 ? "Last command done (1 command done):" : `Last commands done (${done} commands done):`);
    for (const id of op.done.slice(-2)) ctx.out(line(id));
    if (done > 2) ctx.out("  (see more in file .git/rebase-merge/done)");
  }
  if (!left) ctx.out("No commands remaining.");
  else {
    ctx.out(left === 1 ? "Next command to do (1 remaining command):" : `Next commands to do (${left} remaining commands):`);
    for (const id of op.todo.slice(0, 2)) ctx.out(line(id));
    ctx.out('  (use "git rebase --edit-todo" to view and edit)');
  }
  const where = op.branch ? ` branch '${op.branch.slice(11)}' on '${short(store, op.onto)}'` : "";
  if (unmerged || op.message !== undefined) {
    ctx.out(where ? `You are currently rebasing${where}.` : "You are currently rebasing.");
    if (!unmerged) ctx.out('  (all conflicts fixed: run "git rebase --continue")');
    else {
      ctx.out('  (fix conflicts and then run "git rebase --continue")');
      ctx.out('  (use "git rebase --skip" to skip this patch)');
      ctx.out('  (use "git rebase --abort" to check out the original branch)');
    }
  } else {
    // Without git's saved message, git thinks you stopped on purpose to change the commit.
    ctx.out(where ? `You are currently editing a commit while rebasing${where}.` : "You are currently editing a commit during a rebase.");
    ctx.out('  (use "git commit --amend" to amend the current commit)');
    ctx.out('  (use "git rebase --continue" once you are satisfied with your changes)');
  }
  ctx.out("");
}

// The lines git adds below the first one while a cherry-pick or revert is in progress.
function pickHeader(ctx: Ctx, op: PickOp, unmerged: boolean): void {
  const [cmd, doing, name] = op.kind === "revert" ? ["revert", "reverting", "Revert"] : ["cherry-pick", "cherry-picking", "Cherry-pick"];
  ctx.out(op.stopped ? `You are currently ${doing} commit ${short(ctx.world.objects, op.stopped.id)}.` : `${name} currently in progress.`);
  if (unmerged) ctx.out(`  (fix conflicts and run "git ${cmd} --continue")`);
  else if (!op.stopped) ctx.out(`  (run "git ${cmd} --continue" to continue)`);
  else ctx.out(`  (all conflicts fixed: run "git ${cmd} --continue")`);
  ctx.out(`  (use "git ${cmd} --skip" to skip this patch)`);
  ctx.out(`  (use "git ${cmd} --abort" to cancel the ${cmd} operation)`);
  ctx.out("");
}

// The long status, as git prints it. Other commands print the same text.
// advice: the "(use ...)" line under the tracking lines, which commit and cherry-pick leave out.
export function statusBody(ctx: Ctx, amend = false, advice = true): void {
  const all = changes(ctx.world, ctx.name);
  const staged = amend ? [] : // with amend, nothing counts as staged
    all.filter((c) => !c.unmerged && c.x !== " " && c.x !== "?" && Object.hasOwn(LABEL, c.x));
  const unmerged = all.filter((c) => c.unmerged);
  const unstaged = all.filter((c) => !c.unmerged && c.y !== " " && c.y !== "?" && Object.hasOwn(LABEL, c.y));
  const untracked = all.filter((c) => c.x === "?");
  const op = ctx.work.op;
  const merging = op !== undefined && op.kind === "merge";
  const pick = isPick(op) ? op : null;
  ctx.out(whereLine(ctx));
  const branch = headBranch(ctx.repo);
  const track = branch ? trackingLines(ctx, branch, advice) : [];
  if (track.length) { for (const l of track) ctx.out(l); ctx.out(""); }
  if (pick) pickHeader(ctx, pick, unmerged.length > 0);
  if (isRebase(ctx.work.op)) rebaseHeader(ctx, ctx.work.op, unmerged.length > 0);
  if (merging && unmerged.length) {
    ctx.out("You have unmerged paths.");
    ctx.out('  (fix conflicts and run "git commit")');
    ctx.out('  (use "git merge --abort" to abort the merge)');
    ctx.out("");
  } else if (merging) {
    ctx.out("All conflicts fixed but you are still merging.");
    ctx.out('  (use "git commit" to conclude merge)');
    ctx.out("");
  }
  // In the middle of a merge or a stopped cherry-pick git does not offer "restore --staged".
  const unstageHint = !merging && !(pick && pick.stopped && pick.stopped.kind === "cherry-pick");
  if (staged.length) {
    ctx.out("Changes to be committed:");
    if (unstageHint) ctx.out('  (use "git restore --staged <file>..." to unstage)');
    for (const c of staged) ctx.out([{ text: "\t" }, { text: LABEL[c.x] + c.path, tone: "added" }]);
    ctx.out("");
  }
  if (unmerged.length) {
    ctx.out("Unmerged paths:");
    if (unstageHint) ctx.out('  (use "git restore --staged <file>..." to unstage)');
    const deleted = unmerged.some((c) => c.x === "D" || c.y === "D");
    ctx.out(deleted ? '  (use "git add/rm <file>..." as appropriate to mark resolution)' : '  (use "git add <file>..." to mark resolution)');
    for (const c of unmerged) ctx.out([{ text: "\t" }, { text: CLASH[c.x + c.y] + c.path, tone: "removed" }]);
    ctx.out("");
  }
  if (unstaged.length) {
    ctx.out("Changes not staged for commit:");
    ctx.out(`  (use "git add${unstaged.some((c) => c.y === "D") ? "/rm" : ""} <file>..." to update what will be committed)`);
    ctx.out('  (use "git restore <file>..." to discard changes in working directory)');
    for (const c of unstaged) ctx.out([{ text: "\t" }, { text: LABEL[c.y] + c.path, tone: "removed" }]);
    ctx.out("");
  }
  if (untracked.length) {
    ctx.out("Untracked files:");
    ctx.out('  (use "git add <file>..." to include in what will be committed)');
    for (const c of untracked) ctx.out([{ text: "\t" }, { text: c.path, tone: "removed" }]);
    ctx.out("");
  }
  if (staged.length || (merging && !unmerged.length)) return;
  if (amend) ctx.out("No changes"); // and the last line says so
  else if (unstaged.length || unmerged.length) ctx.out('no changes added to commit (use "git add" and/or "git commit -a")');
  else if (untracked.length) ctx.out('nothing added to commit but untracked files present (use "git add" to track)');
  else ctx.out("nothing to commit, working tree clean");
}

export function status(ctx: Ctx, argv: string[]): void {
  const { opts, args, paths } = parseArgs(argv, { "-s": "flag", "--short": "flag", "-b": "flag", "--branch": "flag" }, { "--short": "-s", "--branch": "-b" });
  if (args.length || paths) fail("sim.not-supported", 2, "The simulator shows the status of the whole project, not of single paths.");
  if (!opts["-s"]) { statusBody(ctx); return; }
  if (opts["-b"]) {
    const branch = headBranch(ctx.repo);
    const t = branch ? trackOf(ctx.repo, branch) : null;
    const counts = branch ? trackingCounts(ctx, branch) : null;
    const follows: Span[] = t ? [{ text: "..." }, { text: shortLabel(t.label), tone: "remote" }, { text: counts ? ` [${counts}]` : "" }] : [];
    ctx.out(branch ? [{ text: "## " }, { text: branch, tone: "branch" }, ...follows] : "## HEAD (no branch)");
  }
  for (const c of changes(ctx.world, ctx.name)) ctx.out(shortLine(c));
}
