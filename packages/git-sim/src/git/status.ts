import { fail, parseArgs, type Ctx, type Span } from "../cli.ts";
import { detachedFrom, headBranch } from "../refs.ts";
import { changes, type Change } from "../status.ts";

const LABEL: Record<string, string> = { M: "modified:   ", A: "new file:   ", D: "deleted:    " };

function shortLine(c: Change): Span[] {
  if (c.x === "?") return [{ text: "??", tone: "removed" }, { text: " " + c.path }];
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

// The long status, as git prints it. Other commands print the same text.
// With amend, nothing counts as staged and the last line says so.
export function statusBody(ctx: Ctx, amend = false): void {
  const all = changes(ctx.world, ctx.name);
  const staged = amend ? [] : all.filter((c) => c.x !== " " && c.x !== "?" && Object.hasOwn(LABEL, c.x));
  const unstaged = all.filter((c) => c.y !== " " && c.y !== "?" && c.x !== "U" && c.y !== "U" && Object.hasOwn(LABEL, c.y));
  const untracked = all.filter((c) => c.x === "?");
  ctx.out(whereLine(ctx));
  if (staged.length) {
    ctx.out("Changes to be committed:");
    ctx.out('  (use "git restore --staged <file>..." to unstage)');
    for (const c of staged) ctx.out([{ text: "\t" }, { text: LABEL[c.x] + c.path, tone: "added" }]);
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
  if (staged.length) return;
  if (amend) ctx.out("No changes");
  else if (unstaged.length) ctx.out('no changes added to commit (use "git add" and/or "git commit -a")');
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
