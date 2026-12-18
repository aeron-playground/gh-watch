import { fail, parseArgs, type Ctx } from "../cli.ts";
import { blobText, commitAt, filesAt } from "../objects.ts";
import { matchPaths } from "../paths.ts";
import { headBranch, headId, setHead, setRef, short } from "../refs.ts";
import { find, walk } from "../revs.ts";
import { subjectOf } from "../text.ts";
import { blockedLines, localChanges, moveFiles } from "../trees.ts";
import { checkNewName, checkNoClash, refOf } from "./branch.ts";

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

interface Move { id: string; branch: string | null; label: string; created?: boolean; named: boolean }

// The one place where HEAD moves to another branch or commit.
function go(ctx: Ctx, m: Move): void {
  const oldId = headId(ctx.repo), oldBranch = headBranch(ctx.repo);
  // Git only touches the files when you named where to go.
  if (m.named) {
    const blocked = moveFiles(ctx, oldId, m.id, "safe");
    if (blocked) fail("switch.blocked", 1, ...blockedLines(blocked, "checkout", "switch branches"));
    for (const l of localChanges(ctx, m.id)) ctx.out(l);
  }
  if (!oldBranch && oldId !== m.id) leaving(ctx, oldId, m.id);
  if (m.created) setRef(ctx, refOf(m.branch!), m.id);
  setHead(ctx, m.branch ? refOf(m.branch) : m.id, `checkout: moving from ${oldBranch ?? oldId} to ${m.label}`);
  if (m.created) ctx.err(`Switched to a new branch '${m.branch}'`);
  else if (m.branch) ctx.err(oldBranch === m.branch ? `Already on '${m.branch}'` : `Switched to branch '${m.branch}'`);
  else ctx.err(`HEAD is now at ${describe(ctx, m.id)}`);
}

function newBranch(ctx: Ctx, name: string, rest: string[], badStart: (start: string) => string): void {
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
  go(ctx, { id, branch: name, label: name, created: true, named: rest.length > 0 });
}

function detach(ctx: Ctx, rest: string[]): void {
  if (rest.length > 1) fail("sim.not-supported", 2, "Give one commit to go to.");
  const text = rest[0] ?? "HEAD";
  const found = find(ctx, text);
  if (!("id" in found)) fail("switch.bad-ref", 128, `fatal: invalid reference: ${text}`);
  go(ctx, { id: found.id, branch: null, label: text, named: rest.length > 0 });
}

export function switchTo(ctx: Ctx, argv: string[]): void {
  const a = parseArgs(argv, { "-c": "value", "--create": "value", "--detach": "flag", "-d": "flag" }, { "--create": "-c", "-d": "--detach" });
  const args = [...a.args, ...(a.paths ?? [])];
  const create = last(a.opts["-c"]);
  if (create !== undefined) return newBranch(ctx, create, args, (s) => `fatal: invalid reference: ${s}`);
  if (a.opts["--detach"]) return detach(ctx, args);
  if (!args.length) fail("switch.missing", 128, "fatal: missing branch or commit argument");
  if (args.length > 1) fail("sim.not-supported", 2, "Give one branch to switch to: git switch <branch>");
  let name = args[0];
  if (name === "-") {
    const before = previous(ctx);
    if (!before) fail("switch.bad-ref", 128, "fatal: invalid reference: @{-1}");
    name = before;
  }
  if (has(ctx, name)) return go(ctx, { id: ctx.repo.refs[refOf(name)], branch: name, label: name, named: true });
  if ("id" in find(ctx, name)) fail("switch.need-branch", 128, `fatal: a branch is expected, got commit '${name}'`);
  fail("switch.bad-ref", 128, `fatal: invalid reference: ${name}`);
}

// Copies files back from the index, or from a commit when one is named.
function restorePaths(ctx: Ctx, rev: string | undefined, specs: string[], quiet: boolean): void {
  const store = ctx.world.objects;
  const { files, index } = ctx.work;
  const noMatch = (spec: string): never => fail("checkout.no-match", 1, `error: pathspec '${spec}' did not match any file(s) known to git`);
  const pick = (known: string[]) => {
    const picked = new Set<string>();
    for (const spec of specs) { const hit = matchPaths(spec, known); if (!hit.length) noMatch(spec); for (const p of hit) picked.add(p); }
    return [...picked];
  };
  let count = 0;
  if (rev === undefined) {
    for (const p of pick(Object.keys(index))) {
      const id = index[p].id;
      if (!id) fail("checkout.unmerged", 1, `error: path '${p}' is unmerged`);
      const text = blobText(store, id);
      if (files[p] !== text || !Object.hasOwn(files, p)) { files[p] = text; count++; }
    }
    if (!quiet) ctx.err(`Updated ${count} ${count === 1 ? "path" : "paths"} from the index`);
    return;
  }
  const found = find(ctx, rev);
  if (!("id" in found)) fail("switch.bad-ref", 128, `fatal: invalid reference: ${rev}`);
  const tree = filesAt(store, found.id);
  for (const p of pick(Object.keys(tree))) {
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
  if (!quiet) ctx.err(`Updated ${count} ${count === 1 ? "path" : "paths"} from ${short(store, commitAt(store, found.id).tree)}`);
}

export function checkout(ctx: Ctx, argv: string[]): void {
  const a = parseArgs(argv, { "-b": "value", "--detach": "flag" });
  const create = last(a.opts["-b"]);
  if (create !== undefined) {
    return newBranch(ctx, create, [...a.args, ...(a.paths ?? [])], (s) => `fatal: '${s}' is not a commit and a branch '${create}' cannot be created from it`);
  }
  if (a.opts["--detach"]) return detach(ctx, [...a.args, ...(a.paths ?? [])]);
  if (a.paths && a.paths.length) {
    if (a.args.length > 1) fail("sim.not-supported", 2, "Before the --, give at most one commit: git checkout [<commit>] -- <files>");
    return restorePaths(ctx, a.args[0], a.paths, true);
  }
  const args = a.args;
  if (!args.length) { for (const l of localChanges(ctx, headId(ctx.repo))) ctx.out(l); return; }
  let first = args[0];
  if (first === "-" && args.length === 1) {
    // With nowhere to go back to, git reads the dash as a file name.
    first = previous(ctx) ?? first;
  }
  const found = has(ctx, first) ? { id: ctx.repo.refs[refOf(first)] } : find(ctx, first);
  if (args.length === 1 && has(ctx, first)) return go(ctx, { id: ctx.repo.refs[refOf(first)], branch: first, label: first, named: true });
  if (args.length === 1 && "id" in found) return go(ctx, { id: found.id, branch: null, label: first, named: true });
  if (args.length > 1 && "id" in found) return restorePaths(ctx, first, args.slice(1), false);
  restorePaths(ctx, undefined, args, false);
}
