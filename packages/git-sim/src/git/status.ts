import { fail, parseArgs, type Ctx, type Span } from "../cli.ts";
import { isPick, type PickOp } from "../ops.ts";
import { detachedFrom, headBranch, short } from "../refs.ts";
import { changes, type Change } from "../status.ts";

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
  const d = detachedFrom(ctx);
  return `HEAD detached ${d.at ? "at" : "from"} ${d.name}`;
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
// With amend, nothing counts as staged and the last line says so.
export function statusBody(ctx: Ctx, amend = false): void {
  const all = changes(ctx.world, ctx.name);
  const staged = amend ? [] : all.filter((c) => !c.unmerged && c.x !== " " && c.x !== "?" && Object.hasOwn(LABEL, c.x));
  const unmerged = all.filter((c) => c.unmerged);
  const unstaged = all.filter((c) => !c.unmerged && c.y !== " " && c.y !== "?" && Object.hasOwn(LABEL, c.y));
  const untracked = all.filter((c) => c.x === "?");
  const op = ctx.work.op;
  const merging = op !== undefined && op.kind === "merge";
  const pick = isPick(op) ? op : null;
  ctx.out(whereLine(ctx));
  if (pick) pickHeader(ctx, pick, unmerged.length > 0);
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
  if (amend) ctx.out("No changes");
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
    ctx.out(branch ? [{ text: "## " }, { text: branch, tone: "branch" }] : "## HEAD (no branch)");
  }
  for (const c of changes(ctx.world, ctx.name)) ctx.out(shortLine(c));
}
