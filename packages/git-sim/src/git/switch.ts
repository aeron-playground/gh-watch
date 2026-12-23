import { fail, parseArgs, type Ctx } from "../cli.ts";
import { blobText, commitAt, filesAt } from "../objects.ts";
import { headBranch, headId, setHead, setRef, short } from "../refs.ts";
import { find, findIn, walk } from "../revs.ts";
import { subjectOf } from "../text.ts";
import { blockedLines, localChanges, moveFiles, unmergedPaths } from "../trees.ts";
import { endStopped, isPick, isRebase, reportOp } from "../ops.ts";
import type { OpKind } from "../world.ts";
import { SIDES, fromIndex, pick, sideOf } from "./add.ts";
import { checkNewName, checkNoClash, refOf, startLabel } from "./names.ts";
import { follow, remoteOfLabel, trackingLines } from "../track.ts";

const has = (ctx: Ctx, name: string) => Object.hasOwn(ctx.repo.refs, refOf(name));
const describe = (ctx: Ctx, id: string) => `${short(ctx.world.objects, id)} ${subjectOf(commitAt(ctx.world.objects, id).message)}`;
const last = (v: string[] | true | undefined) => (Array.isArray(v) ? v[v.length - 1] : undefined);

// Where HEAD was before the last switch, read from the reflog. This is what "-" means.
function previous(ctx: Ctx): string | null {
  const start = "checkout: moving from ";
  const e = ctx.work.reflog.find((x) => x.text.startsWith(start));
  return e ? e.text.slice(start.length).split(" ")[0] : null;
}

// Says what happens to the commits of a detached HEAD when you walk away from it.
function leaving(ctx: Ctx, old: string, next: string): void {
  const store = ctx.world.objects;
  const safe = [...Object.values(ctx.repo.refs), ...ctx.work.stash, next];
  const lost = walk(store, [old], safe);
  if (!lost.length) { ctx.err(`Previous HEAD position was ${describe(ctx, old)}`); return; }
  ctx.err(`Warning: you are leaving ${lost.length} ${lost.length === 1 ? "commit" : "commits"} behind, not connected to`);
  ctx.err("any of your branches:");
  ctx.err("");
  for (const id of lost.slice(0, 4)) ctx.err("  " + describe(ctx, id));
  if (lost.length === 5) ctx.err("  " + describe(ctx, lost[4]));
  else if (lost.length > 5) ctx.err(` ... and ${lost.length - 4} more.`);
  ctx.err("");
}

// Git will not move while a file is still in conflict. Prints git's words and returns true then.
function needsMerge(ctx: Ctx): boolean {
  const unmerged = unmergedPaths(ctx);
  for (const p of unmerged) ctx.out(`${p}: needs merge`);
  if (unmerged.length) ctx.err("error: you need to resolve your current index first");
  return unmerged.length > 0;
}

// Checkout forgets a merge or a stopped pick. Returns git's warning, printed after the other lines.
function forgetOp(ctx: Ctx): string | null {
  const op = ctx.work.op;
  if (!op) return null;
  if (isRebase(op)) { delete op.message; return null; }
  if (!isPick(op)) {
    delete ctx.work.op;
    ctx.emit({ type: "op", repo: ctx.name, kind: op.kind, state: "quit" });
    return null;
  }
  const gone = endStopped(ctx);
  reportOp(ctx, op.kind, "quit");
  if (gone === null) return null;
  return gone === "revert" ? "warning: cancelling a revert in progress" : "warning: cancelling a cherry picking in progress";
}

// strict is "git switch", which refuses to leave a merge. "git checkout" leaves it and forgets it.
// follow: the remote label a new branch follows.
interface Move { id: string; branch: string | null; label: string; created?: boolean; named: boolean; strict: boolean; follow?: string }
const DOING: Record<OpKind, string> = { merge: "merging", rebase: "rebasing", "cherry-pick": "cherry-picking", revert: "reverting" };

// The one place where HEAD moves to another branch or commit.
function go(ctx: Ctx, m: Move): number | void {
  const oldId = headId(ctx.repo), oldBranch = headBranch(ctx.repo);
  const op = ctx.work.op;
  if (m.strict && op) fail("switch.in-progress", 128, `fatal: cannot switch branch while ${DOING[op.kind]}`, `Consider "git ${op.kind} --quit" or "git worktree add".`);
  // Git only looks at the files when you named where to go.
  if (m.named) {
    if (needsMerge(ctx)) return ctx.stop("switch.unmerged", 1);
    const blocked = moveFiles(ctx, oldId, m.id, "safe");
    if (blocked) fail("switch.blocked", 1, ...blockedLines(blocked, "checkout", "switch branches"));
    for (const l of localChanges(ctx, m.id)) ctx.out(l);
  }
  const warning = forgetOp(ctx);
  if (!oldBranch && oldId !== m.id) leaving(ctx, oldId, m.id);
  if (m.created) setRef(ctx, refOf(m.branch!), m.id);
  if (m.created && m.follow) follow(ctx, m.branch!, m.follow);
  setHead(ctx, m.branch ? refOf(m.branch) : m.id, `checkout: moving from ${oldBranch ?? oldId} to ${m.label}`);
  if (m.created) ctx.err(`Switched to a new branch '${m.branch}'`);
  else if (m.branch) ctx.err(oldBranch === m.branch ? `Already on '${m.branch}'` : `Switched to branch '${m.branch}'`);
  else ctx.err(`HEAD is now at ${describe(ctx, m.id)}`);
  if (m.branch && !m.created) for (const l of trackingLines(ctx, m.branch, true)) ctx.out(l);
  if (warning) ctx.err(warning);
}

function newBranch(ctx: Ctx, name: string, rest: string[], strict: boolean, badStart: (start: string) => string): number | void {
  if (rest.length > 1) fail("sim.not-supported", 2, "Give the new branch name and, if you want, where it starts.");
  checkNewName(name);
  if (has(ctx, name)) fail("branch.exists", 128, `fatal: a branch named '${name}' already exists`);
  let id = headId(ctx.repo);
  if (rest.length) {
    const found = find(ctx, rest[0]);
    if (!("id" in found)) fail("switch.bad-ref", 128, badStart(rest[0]));
    id = found.id;
  }
  checkNoClash(ctx, name);
  const label = rest.length ? startLabel(ctx, rest[0]) : null;
  return go(ctx, { id, branch: name, label: name, created: true, named: rest.length > 0, strict, follow: label ?? undefined });
}

// A name that works nowhere here: git makes the branch when one remote has it, and follows that label.
function fromRemote(ctx: Ctx, name: string, strict: boolean): number | void | null {
  const store = ctx.world.objects;
  const hits = Object.keys(ctx.repo.remotes ?? {}).map((r) => `refs/remotes/${r}/${name}`)
    .map((full) => ({ full, found: findIn(store, ctx.repo, full) })).filter((h) => "id" in h.found); // like git, HEAD~1 reads as origin/HEAD~1
  if (hits.length > 1) fail("switch.many-remotes", 128, `fatal: '${name}' matched multiple (${hits.length}) remote tracking branches`);
  if (!hits.length) return null;
  checkNewName(name);
  checkNoClash(ctx, name);
  const { full, found } = hits[0];
  return go(ctx, { id: (found as { id: string }).id, branch: name, label: name, created: true, named: true, strict, follow: full });
}

function detach(ctx: Ctx, rest: string[], strict: boolean): number | void {
  if (rest.length > 1) fail("sim.not-supported", 2, "Give one commit to go to.");
  const text = rest[0] ?? "HEAD";
  const found = find(ctx, text);
  if (!("id" in found)) fail("switch.bad-ref", 128, `fatal: invalid reference: ${text}`);
  return go(ctx, { id: found.id, branch: null, label: text, named: rest.length > 0 || !strict, strict });
}

export function switchTo(ctx: Ctx, argv: string[]): number | void {
  const a = parseArgs(argv, { "-c": "value", "--create": "value", "--detach": "flag", "-d": "flag", "--track": "flag", "-t": "flag" },
    { "--create": "-c", "-d": "--detach", "-t": "--track" });
  const args = [...a.args, ...(a.paths ?? [])];
  const create = last(a.opts["-c"]);
  if (create !== undefined) return newBranch(ctx, create, args, true, (s) => `fatal: invalid reference: ${s}`);
  // --track origin/main makes main, which follows origin/main.
  if (a.opts["--track"]) {
    const full = args.length === 1 ? startLabel(ctx, args[0]) : null;
    if (!full) fail("sim.not-supported", 2, "Name one remote label to follow: git switch --track origin/main");
    return newBranch(ctx, remoteOfLabel(ctx.repo, full!)!.branch, args, true, (s) => `fatal: invalid reference: ${s}`);
  }
  if (a.opts["--detach"]) return detach(ctx, args, true);
  if (!args.length) fail("switch.missing", 128, "fatal: missing branch or commit argument");
  if (args.length > 1) fail("sim.not-supported", 2, "Give one branch to switch to: git switch <branch>");
  let name = args[0];
  const dash = name === "-";
  if (dash) {
    const before = previous(ctx);
    if (!before) fail("switch.bad-ref", 128, "fatal: invalid reference: @{-1}");
    name = before;
  }
  if (has(ctx, name)) return go(ctx, { id: ctx.repo.refs[refOf(name)], branch: name, label: name, named: true, strict: true });
  if ("id" in find(ctx, name)) fail("switch.need-branch", 128, `fatal: a branch is expected, got commit '${name}'`);
  const made = dash ? null : fromRemote(ctx, name, true); // git never guesses for "-"
  if (made !== null) return made;
  fail("switch.bad-ref", 128, `fatal: invalid reference: ${dash ? "@{-1}" : name}`);
}

const updated = (count: number, from: string): string => `Updated ${count} ${count === 1 ? "path" : "paths"} from ${from}`;

// Copies files back from a commit.
function restorePaths(ctx: Ctx, rev: string, specs: string[], quiet: boolean): void {
  const store = ctx.world.objects;
  const { files, index } = ctx.work;
  const found = find(ctx, rev);
  if (!("id" in found)) fail("switch.bad-ref", 128, `fatal: invalid reference: ${rev}`);
  const tree = filesAt(store, found.id);
  let count = 0;
  for (const p of pick(specs, Object.keys(tree), "checkout")) {
    const text = blobText(store, tree[p]);
    const same = Object.hasOwn(index, p) && index[p].id === tree[p] && Object.hasOwn(files, p) && files[p] === text;
    if (same) continue;
    for (const k of [...Object.keys(files), ...Object.keys(index)]) {
      if (k.startsWith(p + "/") || p.startsWith(k + "/")) fail("sim.not-supported", 2, `"${k}" is in the way of ${p}. Move or delete it first.`);
    }
    index[p] = { id: tree[p] };
    files[p] = text;
    count++;
  }
  if (!quiet) ctx.err(updated(count, short(store, commitAt(store, found.id).tree)));
}

export function checkout(ctx: Ctx, argv: string[]): number | void {
  const a = parseArgs(argv, { "-b": "value", "--detach": "flag", ...SIDES });
  const create = last(a.opts["-b"]), side = sideOf(argv), [name] = a.args, paths = a.paths ?? [];
  if (side) {
    const no = (why: string): never => fail("checkout.side", 128, `fatal: ${why}`), known = name !== undefined && (has(ctx, name) || "id" in find(ctx, name));
    if (name !== undefined && paths.length && !known) fail("switch.bad-ref", 128, `fatal: invalid reference: ${name}`);
    if (known && a.args.length + paths.length > 1) no("'--merge', '--ours', or '--theirs' cannot be used when checking out of a tree");
    if (known || create !== undefined || a.opts["--detach"]) no("'--ours/--theirs' cannot be used with switching branches");
    if (!a.args.length && !paths.length) no("'--ours/--theirs' needs the paths to check out");
  }
  if (create !== undefined) {
    return newBranch(ctx, create, [...a.args, ...paths], false, (s) => `fatal: '${s}' is not a commit and a branch '${create}' cannot be created from it`);
  }
  if (a.opts["--detach"]) return detach(ctx, [...a.args, ...paths], false);
  if (paths.length) {
    if (a.args.length > 1) fail("sim.not-supported", 2, "Before the --, give at most one commit: git checkout [<commit>] -- <files>");
    return name === undefined ? void fromIndex(ctx, paths, "checkout", side) : restorePaths(ctx, name, paths, true);
  }
  const args = a.args, back = () => ctx.err(updated(fromIndex(ctx, args, "checkout", side), "the index"));
  if (side) return back();
  // "git checkout", "git checkout HEAD" and "git checkout @" stay where they are.
  if (!args.length || (args.length === 1 && (args[0] === "HEAD" || args[0] === "@"))) {
    if (needsMerge(ctx)) return ctx.stop("switch.unmerged", 1);
    for (const l of localChanges(ctx, headId(ctx.repo))) ctx.out(l);
    const warning = forgetOp(ctx);
    if (warning) ctx.err(warning);
    return;
  }
  let first = args[0];
  if (first === "-" && args.length === 1) {
    // With nowhere to go back to, git reads the dash as a file name.
    const before = previous(ctx);
    if (before && (has(ctx, before) || "id" in find(ctx, before))) first = before;
  } else if (args.length === 1 && !has(ctx, first) && !("id" in find(ctx, first))) {
    const made = fromRemote(ctx, first, false);
    if (made !== null) return made;
  }
  const found = has(ctx, first) ? { id: ctx.repo.refs[refOf(first)] } : find(ctx, first);
  if (args.length === 1 && has(ctx, first)) return go(ctx, { id: ctx.repo.refs[refOf(first)], branch: first, label: first, named: true, strict: false });
  if (args.length === 1 && "id" in found) return go(ctx, { id: found.id, branch: null, label: first, named: true, strict: false });
  if (args.length > 1 && "id" in found) return restorePaths(ctx, first, args.slice(1), false);
  back();
}
