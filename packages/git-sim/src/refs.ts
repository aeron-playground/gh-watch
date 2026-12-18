import { fail, type Ctx } from "./cli.ts";
import { counts } from "./difflines.ts";
import { blobText, byteOrder, putCommit, putTree, type Who } from "./objects.ts";
import { plural } from "./text.ts";
import type { Repo } from "./world.ts";

export function headBranch(repo: Repo): string | null {
  return repo.head.startsWith("refs/heads/") ? repo.head.slice(11) : null;
}

export function headId(repo: Repo): string {
  return repo.head.startsWith("refs/") ? repo.refs[repo.head] : repo.head;
}

const sorted = new WeakMap<object, { count: number; ids: string[] }>();

// The short form of an id: 7 characters, or more when another object starts the same way.
export function short(store: Record<string, unknown>, id: string): string {
  let cache = sorted.get(store);
  const count = Object.keys(store).length;
  if (!cache || cache.count !== count) sorted.set(store, (cache = { count, ids: Object.keys(store).sort() }));
  const ids = cache.ids;
  let lo = 0, hi = ids.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (ids[mid] < id) lo = mid + 1; else hi = mid; }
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
    if (!id) fail("commit.unmerged", 128, "error: Committing is not possible because you have unmerged files.", "fatal: Exiting because of an unresolved conflict.");
    blobs[path] = id;
  }
  return putTree(ctx.world.objects, blobs);
}

// Moves the current branch, or HEAD itself when no branch is checked out, and notes it in the reflog.
export function moveHead(ctx: Ctx, to: string, logText: string): void {
  const from = headId(ctx.repo);
  if (ctx.repo.head.startsWith("refs/")) ctx.repo.refs[ctx.repo.head] = to;
  else ctx.repo.head = to;
  ctx.work.reflog.unshift({ from, to, text: logText });
}

// The summary git prints after a commit: " 1 file changed, ..." and one line per new or deleted file.
export function statLines(ctx: Ctx, from: Readonly<Record<string, string>>, to: Readonly<Record<string, string>>): string[] {
  const store = ctx.world.objects;
  let files = 0, added = 0, removed = 0;
  const modes: string[] = [];
  for (const path of [...new Set([...Object.keys(from), ...Object.keys(to)])].sort(byteOrder)) {
    const was = Object.hasOwn(from, path) ? from[path] : undefined;
    const now = Object.hasOwn(to, path) ? to[path] : undefined;
    if (was === now) continue;
    files++;
    const n = counts(was === undefined ? null : blobText(store, was), now === undefined ? null : blobText(store, now));
    added += n.added; removed += n.removed;
    if (was === undefined) modes.push(` create mode 100644 ${path}`);
    if (now === undefined) modes.push(` delete mode 100644 ${path}`);
  }
  if (!files) return [];
  let line = ` ${plural(files, "file", "files")} changed`;
  if (added || !removed) line += `, ${plural(added, "insertion", "insertions")}(+)`;
  if (removed || !added) line += `, ${plural(removed, "deletion", "deletions")}(-)`;
  return [line, ...modes];
}
