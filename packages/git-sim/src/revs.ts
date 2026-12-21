import { fail, type Ctx } from "./cli.ts";
import { commitAt, type Store } from "./objects.ts";
import { headBranch, headId, labelId } from "./refs.ts";
import { NO_ID, type Repo, type World } from "./world.ts";

export type Found =
  | { id: string }
  | { problem: "unknown" | "ambiguous" }
  | { problem: "no-upstream"; branch?: string }
  | { problem: "short-reflog"; count: number; log?: string }
  | { problem: "missing"; note: string }; // a form git knows that the simulator cannot read yet

const HEX = /^[0-9a-f]{4,40}$/;

// A name is HEAD, @, a branch, a full id, a short id, or a reflog entry like HEAD@{1}.
function byName(repo: Repo, name: string): Found {
  if (name === "HEAD" || name === "@") return { id: headId(repo) };
  const up = /^(.*)@\{(u|upstream)\}$/i.exec(name);
  if (up) {
    const branch = up[1] === "" || up[1] === "HEAD" ? headBranch(repo) : up[1];
    if (branch === null) return { problem: "no-upstream" };
    if (!Object.hasOwn(repo.refs, `refs/heads/${branch}`)) return { problem: "unknown" };
    const t = repo.track && Object.hasOwn(repo.track, branch) ? repo.track[branch] : undefined;
    if (!t) return { problem: "no-upstream", branch };
    const id = labelId(repo, `refs/remotes/${t.remote}/${t.merge.replace(/^refs\/heads\//, "")}`);
    return id ? { id } : { problem: "unknown" };
  }
  if (/@\{push\}$/i.test(name)) return { problem: "no-upstream" };
  const log = /^(HEAD|)@\{(\d+)\}$/.exec(name);
  if (log && repo.work) {
    const n = Number(log[2]), entries = repo.work.reflog;
    if (n >= entries.length) return { problem: "short-reflog", count: entries.length };
    return entries[n].to === NO_ID ? { problem: "unknown" } : { id: entries[n].to };
  }
  // The stash is refs/stash, and stash@{n} counts back through its entries.
  const st = /^(?:refs\/)?stash(?:@\{(\d+)\})?$/.exec(name);
  if (st && repo.work && repo.work.stash.length) {
    const n = Number(st[1] ?? 0), list = repo.work.stash;
    return n < list.length ? { id: list[n] } : { problem: "short-reflog", count: list.length, log: "stash" };
  }
  // A remote's name alone means its HEAD label, like origin for origin/HEAD.
  for (const full of [name, `refs/${name}`, `refs/heads/${name}`, `refs/remotes/${name}`, `refs/remotes/${name}/HEAD`]) {
    const id = full.startsWith("refs/") ? labelId(repo, full) : undefined;
    if (id) return { id };
  }
  if (!HEX.test(name)) return { problem: "unknown" };
  if (name.length === 40) return Object.hasOwn(repo.commits, name) ? { id: name } : { problem: "unknown" };
  const hits = Object.keys(repo.commits).filter((id) => id.startsWith(name));
  return hits.length === 1 ? { id: hits[0] } : { problem: hits.length ? "ambiguous" : "unknown" };
}

const SPECIAL = /^(ORIG|MERGE|CHERRY_PICK|REVERT|REBASE|FETCH|BISECT)_HEAD$|^AUTO_MERGE$/;
const REFLOG = "Run git reflog and use the id you need.";

// Says why the simulator cannot read this name yet, or null when it can try.
function missing(repo: Repo, name: string): string | null {
  if (name.startsWith(":/")) return `The simulator cannot search commit messages with "${name}" yet. Find the commit with git log.`;
  if (name.includes(":")) return `The simulator cannot read a file from a commit with "${name}" yet. Use git show with the commit alone.`;
  if (/\^[{!@-]/.test(name)) return `The simulator does not know "${name}" yet. Use the name without the ^ part.`;
  if (SPECIAL.test(name)) return `The simulator does not keep ${name} yet. ${REFLOG}`;
  const at = /^(.*)@\{(.*)\}$/s.exec(name);
  if (!at || /^(u|upstream|push)$/i.test(at[2])) return null;
  const [, base, inner] = at;
  if (inner.startsWith("-")) return `The simulator does not know "${name}" yet. Use the branch name, or git switch - to go back.`;
  if (!/^\d+$/.test(inner)) return `The simulator cannot read dates in a reflog yet. Use a number, like HEAD@{1}.`;
  if (base === "HEAD" || /^(refs\/)?stash$/.test(base)) return null;
  if (base === "" && !headBranch(repo)) return null; // git reads HEAD's reflog when HEAD is detached
  if (base === "@") return `The simulator does not know "${name}" yet. ${REFLOG}`;
  return `In git, ${name} reads the reflog of ${base || headBranch(repo)}. The simulator keeps only HEAD's reflog. ${REFLOG}`;
}

// A revision is a name, then any number of ~, ~n, ^ and ^n steps.
export function findIn(store: Store, repo: Repo, rev: string): Found {
  const m = /^(.*?)((?:[~^]\d*)*)$/s.exec(rev);
  if (!m) return { problem: "unknown" };
  const note = missing(repo, m[1]);
  if (note) return { problem: "missing", note };
  const found = byName(repo, m[1]);
  if (!("id" in found)) return found;
  let id = found.id;
  for (const step of m[2].match(/[~^]\d*/g) ?? []) {
    const n = step.length > 1 ? Number(step.slice(1)) : 1;
    if (step[0] === "^") {
      if (n === 0) continue;
      const parent = commitAt(store, id).parents[n - 1];
      if (!parent) return { problem: "unknown" };
      id = parent;
      continue;
    }
    for (let i = 0; i < n; i++) {
      const parent = commitAt(store, id).parents[0];
      if (!parent) return { problem: "unknown" };
      id = parent;
    }
  }
  return { id };
}

export function find(ctx: Ctx, rev: string): Found {
  const found = findIn(ctx.world.objects, ctx.repo, rev);
  if ("note" in found) fail("sim.not-yet", 2, found.note);
  return found;
}

// The commit a revision names, or null. For tests and for the website.
export function resolve(w: World, rev: string, repo: string = w.me): string | null {
  const r = Object.hasOwn(w.repos, repo) ? w.repos[repo] : undefined;
  if (!r || typeof rev !== "string") return null;
  const found = findIn(w.objects, r, rev);
  return "id" in found ? found.id : null;
}

const USE = ["Use '--' to separate paths from revisions, like this:", "'git <command> [<revision>...] -- [<file>...]'"];

// Git's words for a revision that cannot be found, for commands that also take paths.
export function badRev(ctx: Ctx, rev: string, found: Found, dashed = false): never {
  if ("id" in found) throw new Error("not a problem");
  if (found.problem === "no-upstream") {
    const branch = found.branch ?? headBranch(ctx.repo);
    fail("git.no-upstream", 128, branch ? `fatal: no upstream configured for branch '${branch}'` : "fatal: HEAD does not point to a branch");
  }
  if (found.problem === "short-reflog") fail("git.bad-revision", 128, `fatal: log for '${found.log ?? "HEAD"}' only has ${found.count} entries`);
  if (dashed) fail("git.bad-revision", 128, `fatal: bad revision '${rev}'`);
  const lines = [`fatal: ambiguous argument '${rev}': unknown revision or path not in the working tree.`, ...USE];
  if (found.problem === "ambiguous") lines.unshift(`error: short object ID ${rev} is ambiguous`);
  fail("git.bad-revision", 128, ...lines);
}

export function bothRevAndFile(rev: string): never {
  fail("git.ambiguous-argument", 128, `fatal: ambiguous argument '${rev}': both revision and filename`, ...USE);
}

// Every commit reachable from the tips, the tips included.
export function ancestors(store: Store, tips: string[]): Set<string> {
  const seen = new Set<string>(tips);
  const todo = [...tips];
  while (todo.length) for (const p of commitAt(store, todo.pop()!).parents) if (!seen.has(p)) { seen.add(p); todo.push(p); }
  return seen;
}

// True when a is b, or b has a somewhere in its past.
export function isAncestor(store: Store, a: string, b: string): boolean {
  return a === b || ancestors(store, [b]).has(a);
}

// The newest commits that both a and b have in their past.
export function mergeBases(store: Store, a: string, b: string): string[] {
  const left = ancestors(store, [a]);
  const common = [...ancestors(store, [b])].filter((id) => left.has(id));
  const older = ancestors(store, common.flatMap((id) => commitAt(store, id).parents)); // one walk, not one per commit
  return common.filter((id) => !older.has(id)).sort((x, y) => commitAt(store, y).committer.time - commitAt(store, x).committer.time || (x < y ? -1 : 1));
}

// Walks history like git log: newest commit time first, and on a tie the one found first.
export function walk(store: Store, tips: string[], hide: string[] = []): string[] {
  const hidden = hide.length ? ancestors(store, hide) : new Set<string>();
  const seen = new Set<string>();
  const queue: string[] = [];
  const time = (id: string) => commitAt(store, id).committer.time;
  const push = (id: string) => {
    if (seen.has(id) || hidden.has(id)) return;
    seen.add(id);
    let at = 0;
    while (at < queue.length && time(queue[at]) >= time(id)) at++;
    queue.splice(at, 0, id);
  };
  for (const tip of tips) push(tip);
  const out: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    out.push(id);
    for (const p of commitAt(store, id).parents) push(p);
  }
  return out;
}

// The commits of from..to, in git log order. With no from, all of to's history.
export function between(store: Store, from: string | null, to: string): string[] {
  return walk(store, [to], from ? [from] : []);
}

// True when the working folder has this file or folder.
export function onDisk(ctx: Ctx, spec: string): boolean {
  let s = spec;
  while (s.startsWith("./")) s = s.slice(2);
  s = s.replace(/\/+$/, "");
  if (s === "." || s === "") return true;
  return Object.keys(ctx.work.files).some((k) => k === s || k.startsWith(s + "/"));
}

// Git warns when a branch name could also be read as the start of an object id.
function warnIfAmbiguous(ctx: Ctx, rev: string): void {
  const name = /^(.*?)((?:[~^]\d*)*)$/s.exec(rev)![1];
  if (!HEX.test(name) || name.length === 40) return;
  const isRef = [`refs/${name}`, `refs/heads/${name}`, `refs/remotes/${name}`].some((full) => Object.hasOwn(ctx.repo.refs, full));
  if (isRef && Object.keys(ctx.world.objects).some((id) => id.startsWith(name))) ctx.err(`warning: refname '${name}' is ambiguous.`);
}

export interface RevArg { text: string; from?: string; to: string } // from is set for a range like a..b

// Reads one revision or one a..b range. Returns null when it is neither.
function revArg(ctx: Ctx, text: string): RevArg | Found {
  if (text.includes("...")) fail("sim.not-supported", 2, "The simulator does not know the three-dot form (a...b) yet. Use two dots: a..b");
  const cut = text.indexOf("..");
  if (cut < 0) {
    const f = find(ctx, text);
    if (!("id" in f)) return f;
    warnIfAmbiguous(ctx, text);
    return { text, to: f.id };
  }
  const a = text.slice(0, cut) || "HEAD", b = text.slice(cut + 2) || "HEAD";
  const left = find(ctx, a), right = find(ctx, b);
  if (!("id" in left)) return left;
  if (!("id" in right)) return right;
  warnIfAmbiguous(ctx, a);
  warnIfAmbiguous(ctx, b);
  return { text, from: left.id, to: right.id };
}

// Splits what follows a command into revisions and paths, the way git does.
export function revsAndPaths(ctx: Ctx, args: string[], dashed: string[] | null): { revs: RevArg[]; files: string[] } {
  const revs: RevArg[] = [];
  let i = 0;
  for (; i < args.length; i++) {
    const r = revArg(ctx, args[i]);
    if (!("to" in r)) {
      if (dashed !== null || !onDisk(ctx, args[i])) badRev(ctx, args[i], r as Found, dashed !== null);
      break;
    }
    if (dashed === null && onDisk(ctx, args[i])) bothRevAndFile(args[i]);
    revs.push(r);
  }
  if (dashed !== null) return { revs, files: dashed };
  const files = args.slice(i);
  for (const f of files) if (!onDisk(ctx, f)) badRev(ctx, f, { problem: "unknown" });
  return { revs, files };
}

// For commands that take at most one revision and then paths, like reset.
export function revThenPaths(ctx: Ctx, args: string[], dashed: string[] | null): { rev?: string; id?: string; files: string[] } {
  const first = args[0];
  if (dashed !== null) {
    if (args.length > 1) fail("sim.not-supported", 2, "Before the --, give at most one commit.");
    if (first === undefined) return { files: dashed };
    const f = find(ctx, first);
    if (!("id" in f)) fail("git.bad-revision", 128, `fatal: Failed to resolve '${first}' as a valid ${dashed.length ? "tree" : "revision"}.`);
    return { rev: first, id: f.id, files: dashed };
  }
  if (first === undefined) return { files: [] };
  const f: Found = first.includes("..") ? { problem: "unknown" } : find(ctx, first);
  const isRev = "id" in f;
  if (isRev && onDisk(ctx, first)) bothRevAndFile(first);
  if (!isRev && !onDisk(ctx, first)) badRev(ctx, first, f);
  // Git only checks the first word. The words after it are taken as paths.
  return "id" in f ? { rev: first, id: f.id, files: args.slice(1) } : { files: args };
}
