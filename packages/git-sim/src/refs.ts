import type { Ctx } from "./cli.ts";
import { counts } from "./difflines.ts";
import { addedIds, blobText, byteOrder, putCommit, putTree, type Store, type Who } from "./objects.ts";
import { plural } from "./text.ts";
import type { Repo } from "./world.ts";

export function headBranch(repo: Repo): string | null {
  return repo.head.startsWith("refs/heads/") ? repo.head.slice(11) : null;
}

export function headId(repo: Repo): string {
  return repo.head.startsWith("refs/") ? repo.refs[repo.head] : repo.head;
}

const sorted = new WeakMap<Store, { seen: number; ids: string[] }>(); // seen: how many added ids are in ids

// The short form of an id: 7 characters, or more when another object starts the same way.
export function short(store: Store, id: string): string {
  const fresh = addedIds(store);
  let cache = sorted.get(store);
  if (!cache) sorted.set(store, (cache = { seen: fresh.length, ids: Object.keys(store).sort() }));
  const ids = cache.ids;
  const place = (x: string) => { let lo = 0, hi = ids.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (ids[mid] < x) lo = mid + 1; else hi = mid; } return lo; };
  for (; cache.seen < fresh.length; cache.seen++) ids.splice(place(fresh[cache.seen]), 0, fresh[cache.seen]);
  const lo = place(id);
  const shared = (other: string | undefined) => {
    if (other === undefined || other === id) return 0;
    let n = 0;
    while (n < 40 && other[n] === id[n]) n++;
    return n;
  };
  const near = ids[lo] === id ? ids[lo + 1] : ids[lo];
  return id.slice(0, Math.max(7, shared(ids[lo - 1]) + 1, shared(near) + 1));
}

// Writes a commit by the user, now. The author can be someone else, as when a commit is copied.
export function makeCommit(ctx: Ctx, c: { tree: string; parents: string[]; message: string; author?: Who }): string {
  const who: Who = { name: ctx.world.user.name, email: ctx.world.user.email, time: ctx.world.clock };
  const id = putCommit(ctx.world.objects, { tree: c.tree, parents: c.parents, author: c.author ?? who, committer: who, message: c.message });
  ctx.repo.commits[id] = 1;
  return id;
}

// The tree that the index describes.
export function indexTree(ctx: Ctx): string {
  const blobs: Record<string, string> = {};
  for (const path of Object.keys(ctx.work.index)) {
    const id = ctx.work.index[path].id;
    if (!id) throw new Error("the index still has a conflict");
    blobs[path] = id;
  }
  return putTree(ctx.world.objects, blobs);
}

// Moves the current branch, or HEAD itself when no branch is checked out, and notes it in the reflog.
export function moveHead(ctx: Ctx, to: string, logText: string): void {
  const from = headId(ctx.repo), detached = !ctx.repo.head.startsWith("refs/");
  if (!detached) ctx.repo.refs[ctx.repo.head] = to;
  else ctx.repo.head = to;
  logHead(ctx, detached, from, to, logText);
}

// Adds a line to HEAD's reflog. Git writes none when a detached HEAD stays on the same commit.
export function logHead(ctx: Ctx, wasDetached: boolean, from: string, to: string, text: string): void {
  if (wasDetached && !ctx.repo.head.startsWith("refs/") && from === to) return;
  ctx.work.reflog.unshift({ from, to, text });
}

type Files = Readonly<Record<string, string>>;
interface FileCount { path: string; added: number; removed: number; isNew: boolean; isGone: boolean }

// How many lines each file gained and lost between two lists of files.
function fileCounts(ctx: Ctx, from: Files, to: Files): FileCount[] {
  const store = ctx.world.objects;
  const out: FileCount[] = [];
  for (const path of [...new Set([...Object.keys(from), ...Object.keys(to)])].sort(byteOrder)) {
    const was = Object.hasOwn(from, path) ? from[path] : undefined;
    const now = Object.hasOwn(to, path) ? to[path] : undefined;
    if (was === now) continue;
    const n = counts(was === undefined ? null : blobText(store, was), now === undefined ? null : blobText(store, now));
    out.push({ path, added: n.added, removed: n.removed, isNew: was === undefined, isGone: now === undefined });
  }
  return out;
}

function summary(rows: FileCount[]): string[] {
  if (!rows.length) return [];
  let added = 0, removed = 0;
  const modes: string[] = [];
  for (const r of rows) {
    added += r.added; removed += r.removed;
    if (r.isNew) modes.push(` create mode 100644 ${r.path}`);
    if (r.isGone) modes.push(` delete mode 100644 ${r.path}`);
  }
  let line = ` ${plural(rows.length, "file", "files")} changed`;
  if (added || !removed) line += `, ${plural(added, "insertion", "insertions")}(+)`;
  if (removed || !added) line += `, ${plural(removed, "deletion", "deletions")}(-)`;
  return [line, ...modes];
}

// The summary git prints after a commit: " 1 file changed, ..." and one line per new or deleted file.
export function statLines(ctx: Ctx, from: Files, to: Files): string[] {
  return summary(fileCounts(ctx, from, to));
}

const STAT_WIDTH = 80; // git draws the picture for a screen 80 letters wide when it cannot see a real one

// The picture git draws after a merge: " README.md | 2 +-" for each file, then the summary.
export function statPicture(ctx: Ctx, from: Files, to: Files): string[] {
  const rows = fileCounts(ctx, from, to);
  if (!rows.length) return [];
  const most = Math.max(...rows.map((r) => r.added + r.removed));
  const digits = String(most).length;
  let nameW = Math.max(...rows.map((r) => r.path.length));
  let barW = most;
  const room = STAT_WIDTH - digits - 6; // what is left for the name and the bar
  if (nameW + barW > room) {
    // The bar gets at most three eighths of the screen, the name gets the rest.
    barW = Math.min(barW, Math.max(6, Math.floor((STAT_WIDTH * 3) / 8) - digits - 6));
    if (nameW > room - barW) nameW = room - barW; else barW = room - nameW;
  }
  // A long bar is shrunk, but a file that changed never shrinks to nothing.
  const shrink = (n: number) => (n ? 1 + Math.floor((n * (barW - 1)) / most) : 0);
  const out: string[] = [];
  for (const r of rows) {
    let name = r.path;
    if (name.length > nameW) {
      name = name.slice(name.length - (nameW - 3));
      const slash = name.indexOf("/");
      name = "..." + (slash < 0 ? name : name.slice(slash));
    }
    let plus = r.added, minus = r.removed;
    if (barW <= most) {
      let total = shrink(plus + minus);
      if (total < 2 && plus && minus) total = 2;
      if (plus < minus) { plus = shrink(plus); minus = total - plus; }
      else { minus = shrink(minus); plus = total - minus; }
    }
    const bar = "+".repeat(plus) + "-".repeat(minus);
    out.push(` ${name.padEnd(nameW)} | ${String(r.added + r.removed).padStart(digits)}${bar ? " " + bar : ""}`);
  }
  return [...out, ...summary(rows)];
}

// Points HEAD at a branch ("refs/heads/x") or straight at a commit, and notes it in the reflog.
export function setHead(ctx: Ctx, to: string, logText: string): void {
  const from = headId(ctx.repo), detached = !ctx.repo.head.startsWith("refs/");
  ctx.repo.head = to;
  logHead(ctx, detached, from, headId(ctx.repo), logText);
}

// Sets a ref, or deletes it when id is null.
export function setRef(ctx: Ctx, name: string, id: string | null): void {
  if (id === null) delete ctx.repo.refs[name];
  else ctx.repo.refs[name] = id;
}

// "git" when git itself refuses the name, "sim" when only the simulator does, null when it is fine.
export function branchNameProblem(name: string): "git" | "sim" | null {
  if (name === "" || name === "HEAD" || name.startsWith("-") || name.startsWith("/") || name.endsWith("/") || name.endsWith(".")) return "git";
  if (name.includes("..") || name.includes("//") || name.includes("@{") || /[\x00-\x20\x7f~^:?*[\\]/.test(name)) return "git";
  if (name.split("/").some((part) => part.startsWith(".") || part.endsWith(".lock"))) return "git";
  if (!/^[A-Za-z0-9._/-]+$/.test(name) || /^[0-9a-f]{40}$/.test(name)) return "sim";
  return null;
}

// The ref that is in the way: git cannot have both "fix" and "fix/typo".
export function refInTheWay(repo: Repo, full: string, ignore?: string): string | null {
  for (const other of Object.keys(repo.refs)) {
    if (other === ignore) continue;
    if (other.startsWith(full + "/") || full.startsWith(other + "/")) return other;
  }
  return null;
}

// Where a detached HEAD came from, read from the reflog the way git status does.
export function detachedFrom(ctx: Ctx): { name: string; at: boolean } {
  const head = headId(ctx.repo);
  const entry = ctx.work.reflog.find((e) => e.text.startsWith("checkout: moving from "));
  if (!entry) return { name: short(ctx.world.objects, head), at: true };
  const target = entry.text.slice(entry.text.lastIndexOf(" to ") + 4);
  let name = short(ctx.world.objects, entry.to);
  for (const full of [target, `refs/${target}`, `refs/heads/${target}`, `refs/remotes/${target}`]) {
    if (!full.startsWith("refs/") || !Object.hasOwn(ctx.repo.refs, full)) continue;
    if (ctx.repo.refs[full] === entry.to) name = full.replace(/^refs\/remotes\//, "");
    break;
  }
  return { name, at: head === entry.to };
}
