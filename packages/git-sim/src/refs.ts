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
