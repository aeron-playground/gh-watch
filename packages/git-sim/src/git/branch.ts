import { fail, parseArgs, type Ctx, type Span, type Tone } from "../cli.ts";
import type { ErrCode } from "../errors.ts";
import { byteOrder, commitAt } from "../objects.ts";
import { branchNameProblem, detachedFrom, headBranch, headId, labelId, refInTheWay, setRef, short } from "../refs.ts";
import { follow, remoteOfLabel, shortLabel, trackOf, trackingCounts } from "../track.ts";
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

function list(ctx: Ctx, verbose: number, all: boolean, remotes: boolean): void {
  const store = ctx.world.objects;
  const rows: { mark: string; name: string; tone: Tone; id: string; to?: string; branch?: string }[] = [];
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
      rows.push({ mark: current ? "* " : "  ", name: full.slice(11), tone: current ? "head" : "branch", id: ctx.repo.refs[full], branch: full.slice(11) });
    }
  }
  if (all || remotes) {
    const sym = ctx.repo.sym ?? {};
    for (const full of [...names, ...Object.keys(sym)].sort(byteOrder)) {
      if (!full.startsWith("refs/remotes/")) continue;
      const name = (all ? "remotes/" : "") + shortLabel(full);
      if (Object.hasOwn(sym, full)) rows.push({ mark: "  ", name, tone: "remote", id: labelId(ctx.repo, full) ?? "", to: shortLabel(sym[full]) });
      else rows.push({ mark: "  ", name, tone: "remote", id: ctx.repo.refs[full] });
    }
  }
  const width = Math.max(0, ...rows.map((r) => r.name.length));
  for (const r of rows) {
    const spans: Span[] = [{ text: r.mark }, { text: r.name, tone: r.tone }];
    // A symbolic label shows where it points instead of an id.
    if (r.to !== undefined) spans.push({ text: `${verbose ? " ".repeat(width - r.name.length) : ""} -> ${r.to}` });
    else if (verbose) {
      spans.push({ text: `${" ".repeat(width - r.name.length)} ${short(store, r.id)} ` });
      const t = verbose > 1 && r.branch ? trackOf(ctx.repo, r.branch) : null;
      if (t) {
        const counts = trackingCounts(ctx, r.branch!);
        spans.push({ text: "[" }, { text: shortLabel(t.label), tone: "remote" }, { text: `${counts ? ": " + counts : ""}] ` });
      }
      spans.push({ text: subjectOf(commitAt(store, r.id).message) });
    }
    ctx.out(spans);
  }
}

// Git checks a branch against the label it follows, or against HEAD when it follows none.
function merged(ctx: Ctx, name: string, id: string): boolean {
  const store = ctx.world.objects, head = headId(ctx.repo);
  const t = trackOf(ctx.repo, name), up = t ? labelId(ctx.repo, t.label) : undefined;
  const inHead = isAncestor(store, id, head);
  if (!up || up === head) return inHead;
  const inUp = isAncestor(store, id, up);
  if (inUp && !inHead) { ctx.err(`warning: deleting branch '${name}' that has been merged to`); ctx.err(`         '${t!.label}', but not yet merged to HEAD`); }
  if (!inUp && inHead) { ctx.err(`warning: not deleting branch '${name}' that is not yet merged to`); ctx.err(`         '${t!.label}', even though it is merged to HEAD`); }
  return inUp;
}

// Forgets what a branch follows.
function untrack(ctx: Ctx, name: string): void {
  if (ctx.repo.track && Object.hasOwn(ctx.repo.track, name)) { const { [name]: _, ...rest } = ctx.repo.track; ctx.repo.track = rest; }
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
    if (!force && !merged(ctx, name, id)) { ctx.err(`error: the branch '${name}' is not fully merged`); failed = "branch.not-merged"; continue; }
    setRef(ctx, full, null);
    untrack(ctx, name);
    ctx.out(`Deleted branch ${name} (was ${short(store, id)}).`);
  }
  if (failed) return ctx.stop(failed, 1);
}

// git branch -d -r origin/fix: removes the label only, with no merged check, as git does.
function removeRemote(ctx: Ctx, names: string[]): number | void {
  if (!names.length) fail("branch.name-required", 128, "fatal: branch name required");
  let failed: ErrCode | undefined;
  for (const name of names) {
    const full = `refs/remotes/${name}`;
    if (ctx.repo.sym && Object.hasOwn(ctx.repo.sym, full)) fail("sim.not-supported", 2, `The simulator does not delete ${name}. It names another label.`);
    if (!Object.hasOwn(ctx.repo.refs, full)) { ctx.err(`error: remote-tracking branch '${name}' not found`); failed = "branch.not-found"; continue; }
    const id = ctx.repo.refs[full];
    setRef(ctx, full, null);
    ctx.out(`Deleted remote-tracking branch ${name} (was ${short(ctx.world.objects, id)}).`);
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
  const t = ctx.repo.track && Object.hasOwn(ctx.repo.track, from) ? ctx.repo.track[from] : undefined;
  if (t) { untrack(ctx, from); ctx.repo.track = { ...ctx.repo.track, [to]: t }; }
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
  const label = start === undefined ? null : startLabel(ctx, start);
  if (label) follow(ctx, name, label);
}

// The remote label a new branch starts from, which the branch then follows, as git sets it up.
export function startLabel(ctx: Ctx, start: string): string | null {
  for (const full of [start, `refs/remotes/${start}`]) if (remoteOfLabel(ctx.repo, full)) return full;
  return null;
}

// git branch -u <label> [<branch>]: the branch follows that remote label.
function setUpstream(ctx: Ctx, label: string, args: string[]): void {
  if (args.length > 1) fail("sim.not-supported", 2, "Give the label and, if you want, one branch: git branch -u origin/main [<branch>]");
  const name = args[0] ?? headBranch(ctx.repo);
  if (name === null) fail("branch.detached", 128, `fatal: could not set upstream of HEAD to ${label} when it does not point to any branch`);
  if (!has(ctx, name!)) fail("branch.missing", 128, `fatal: branch '${name}' does not exist`);
  const full = startLabel(ctx, label);
  if (!full) {
    if (has(ctx, label)) fail("sim.not-supported", 2, "The simulator lets a branch follow only a remote label, like origin/main.");
    fail("branch.bad-upstream", 128, `fatal: the requested upstream branch '${label}' does not exist`);
  }
  follow(ctx, name!, full!);
}

function unsetUpstream(ctx: Ctx, args: string[]): void {
  if (args.length > 1) fail("sim.not-supported", 2, "Name one branch: git branch --unset-upstream [<branch>]");
  const name = args[0] ?? headBranch(ctx.repo);
  if (name === null) fail("sim.not-supported", 2, "Name the branch: git branch --unset-upstream <branch>");
  if (!has(ctx, name!)) fail("branch.missing", 128, `fatal: branch '${name}' does not exist`);
  if (!trackOf(ctx.repo, name!)) fail("branch.no-upstream", 128, `fatal: branch '${name}' has no upstream information`);
  untrack(ctx, name!);
}

export function branch(ctx: Ctx, argv: string[]): number | void {
  const a = parseArgs(argv, {
    "-d": "flag", "--delete": "flag", "-D": "flag", "-m": "flag", "--move": "flag", "-f": "flag", "--force": "flag", "-v": "flag", "--verbose": "flag",
    "-a": "flag", "--all": "flag", "-r": "flag", "--remotes": "flag", "-l": "flag", "--list": "flag", "--show-current": "flag", "-u": "value", "--set-upstream-to": "value",
    "--unset-upstream": "flag",
  }, { "--delete": "-d", "--move": "-m", "--force": "-f", "--verbose": "-v", "--all": "-a", "--remotes": "-r", "--list": "-l", "--set-upstream-to": "-u" });
  // -vv adds what each branch follows. parseArgs keeps a flag once, so count the v's here.
  const verbose = argv.reduce((n, w) => n + (w === "--verbose" ? 1 : /^-[a-zA-Z]+$/.test(w) ? (w.match(/v/g) ?? []).length : 0), 0);
  const o = a.opts;
  const args = [...a.args, ...(a.paths ?? [])];
  const up = o["-u"];
  if (up !== undefined && up !== true) return setUpstream(ctx, up[up.length - 1], args);
  if (o["--unset-upstream"]) return unsetUpstream(ctx, args);
  if (o["--show-current"]) { const b = headBranch(ctx.repo); if (b) ctx.out(b); return; }
  if ((o["-d"] || o["-D"]) && o["-r"]) return removeRemote(ctx, args);
  if (o["-d"] || o["-D"]) return remove(ctx, args, o["-D"] === true || o["-f"] === true);
  if (o["-m"]) return rename(ctx, args);
  if (o["-l"] || !args.length) return list(ctx, verbose, o["-a"] === true, o["-r"] === true);
  if (args.length > 2) fail("sim.not-supported", 2, "To make a branch, give its name and, if you want, where it starts: git branch <name> [<start>]");
  create(ctx, args[0], args[1], o["-f"] === true);
}
