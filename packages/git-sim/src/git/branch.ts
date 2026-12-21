import { fail, parseArgs, type Ctx, type Span, type Tone } from "../cli.ts";
import type { ErrCode } from "../errors.ts";
import { byteOrder, commitAt } from "../objects.ts";
import { branchNameProblem, detachedFrom, headBranch, headId, refInTheWay, setRef, short } from "../refs.ts";
import { find, isAncestor } from "../revs.ts";
import { isRebase } from "../ops.ts";
import { subjectOf } from "../text.ts";
import { NO_ID, WORK_DIR } from "../world.ts";

export const refOf = (name: string) => "refs/heads/" + name;
const has = (ctx: Ctx, name: string) => Object.hasOwn(ctx.repo.refs, refOf(name));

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

function list(ctx: Ctx, verbose: boolean, all: boolean, remotes: boolean): void {
  const store = ctx.world.objects;
  const rows: { mark: string; name: string; tone: Tone; id: string }[] = [];
  const names = Object.keys(ctx.repo.refs).sort(byteOrder);
  if (!remotes) {
    if (!headBranch(ctx.repo)) {
      const d = detachedFrom(ctx);
      const op = ctx.work.op;
      const what = !isRebase(op) ? `HEAD detached ${d.at ? "at" : "from"} ${d.name}`
        : `no branch, rebasing ${op.branch ? op.branch.slice(11) : `detached HEAD ${d.name}`}`;
      rows.push({ mark: "* ", name: `(${what})`, tone: "head", id: headId(ctx.repo) });
    }
    for (const full of names) {
      if (!full.startsWith("refs/heads/")) continue;
      const current = ctx.repo.head === full;
      rows.push({ mark: current ? "* " : "  ", name: full.slice(11), tone: current ? "head" : "branch", id: ctx.repo.refs[full] });
    }
  }
  if (all || remotes) {
    for (const full of names) if (full.startsWith("refs/remotes/")) rows.push({ mark: "  ", name: (all ? "remotes/" : "") + full.slice(13), tone: "remote", id: ctx.repo.refs[full] });
  }
  const width = Math.max(0, ...rows.map((r) => r.name.length));
  for (const r of rows) {
    const spans: Span[] = [{ text: r.mark }, { text: r.name, tone: r.tone }];
    if (verbose) spans.push({ text: `${" ".repeat(width - r.name.length)} ${short(store, r.id)} ${subjectOf(commitAt(store, r.id).message)}` });
    ctx.out(spans);
  }
}

// HEAD is on it, or a rebase will put it back there.
const inUse = (ctx: Ctx, full: string) => ctx.repo.head === full || (isRebase(ctx.work.op) && ctx.work.op.branch === full);

function remove(ctx: Ctx, names: string[], force: boolean): number | void {
  if (!names.length) fail("branch.name-required", 128, "fatal: branch name required");
  const store = ctx.world.objects;
  let failed: ErrCode | undefined;
  for (const name of names) {
    const full = refOf(name);
    if (!has(ctx, name)) { ctx.err(`error: branch '${name}' not found`); failed = "branch.not-found"; continue; }
    if (inUse(ctx, full)) { ctx.err(`error: cannot delete branch '${name}' used by worktree at '${WORK_DIR}'`); failed = "branch.current"; continue; }
    const id = ctx.repo.refs[full];
    if (!force && !isAncestor(store, id, headId(ctx.repo))) { ctx.err(`error: the branch '${name}' is not fully merged`); failed = "branch.not-merged"; continue; }
    setRef(ctx, full, null);
    ctx.out(`Deleted branch ${name} (was ${short(store, id)}).`);
  }
  if (failed) return ctx.stop(failed, 1);
}

function rename(ctx: Ctx, args: string[]): void {
  if (!args.length) fail("branch.name-required", 128, "fatal: branch name required");
  if (args.length > 2) fail("sim.not-supported", 2, "To rename a branch, give the old name and the new name: git branch -m <old> <new>");
  const current = headBranch(ctx.repo);
  if (args.length === 1 && !current) fail("branch.no-current", 128, "fatal: cannot rename the current branch while not on any");
  const from = args.length === 1 ? current! : args[0], to = args[args.length - 1];
  if (!has(ctx, from)) fail("branch.no-such-branch", 128, `fatal: no branch named '${from}'`);
  checkNewName(to);
  if (from !== to && has(ctx, to)) fail("branch.exists", 128, `fatal: a branch named '${to}' already exists`);
  const op = ctx.work.op;
  if (isRebase(op) && op.branch === refOf(from) && !ctx.repo.head.startsWith("refs/")) fail("branch.rebasing", 128, `fatal: branch ${refOf(from)} is being rebased at ${WORK_DIR}`); // git sees it only while HEAD is detached
  if (from === to) return;
  const other = refInTheWay(ctx.repo, refOf(to), refOf(from));
  if (other) fail("branch.ref-clash", 128, `error: '${other}' exists; cannot create '${refOf(to)}'`, "fatal: branch rename failed");
  const id = ctx.repo.refs[refOf(from)];
  setRef(ctx, refOf(from), null);
  setRef(ctx, refOf(to), id);
  if (ctx.repo.head !== refOf(from)) return;
  ctx.repo.head = refOf(to);
  // Real git notes a rename of the current branch as two steps: HEAD lets go, then HEAD points again.
  const text = `Branch: renamed ${refOf(from)} to ${refOf(to)}`;
  ctx.work.reflog.unshift({ from: id, to: NO_ID, text });
  ctx.work.reflog.unshift({ from: NO_ID, to: id, text });
}

function create(ctx: Ctx, name: string, start: string | undefined, force: boolean): void {
  checkNewName(name);
  const exists = has(ctx, name);
  if (exists && !force) fail("branch.exists", 128, `fatal: a branch named '${name}' already exists`);
  if (exists && inUse(ctx, refOf(name))) fail("branch.in-use", 128, `fatal: cannot force update the branch '${name}' used by worktree at '${WORK_DIR}'`);
  const found = find(ctx, start ?? "HEAD");
  if (!("id" in found)) fail("branch.bad-start", 128, `fatal: not a valid object name: '${start}'`);
  if (!exists) checkNoClash(ctx, name);
  setRef(ctx, refOf(name), found.id);
}

export function branch(ctx: Ctx, argv: string[]): number | void {
  const a = parseArgs(argv, {
    "-d": "flag", "--delete": "flag", "-D": "flag", "-m": "flag", "--move": "flag", "-f": "flag", "--force": "flag", "-v": "flag", "--verbose": "flag",
    "-a": "flag", "--all": "flag", "-r": "flag", "--remotes": "flag", "-l": "flag", "--list": "flag", "--show-current": "flag", "-u": "value", "--set-upstream-to": "value",
  }, { "--delete": "-d", "--move": "-m", "--force": "-f", "--verbose": "-v", "--all": "-a", "--remotes": "-r", "--list": "-l", "--set-upstream-to": "-u" });
  const o = a.opts;
  const args = [...a.args, ...(a.paths ?? [])];
  if (o["-u"]) fail("sim.not-yet", 2, 'The simulator does not have "git branch -u" yet.');
  if (o["--show-current"]) { const b = headBranch(ctx.repo); if (b) ctx.out(b); return; }
  if (o["-d"] || o["-D"]) return remove(ctx, args, o["-D"] === true || o["-f"] === true);
  if (o["-m"]) return rename(ctx, args);
  if (o["-l"] || !args.length) return list(ctx, o["-v"] === true, o["-a"] === true, o["-r"] === true);
  if (args.length > 2) fail("sim.not-supported", 2, "To make a branch, give its name and, if you want, where it starts: git branch <name> [<start>]");
  create(ctx, args[0], args[1], o["-f"] === true);
}
