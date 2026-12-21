import { blobText, byteOrder, filesAt } from "./objects.ts";
import { headId } from "./refs.ts";
import type { IndexEntry, World } from "./world.ts";

// The two letters git status --short prints for a path.
export interface Change { path: string; x: string; y: string; unmerged?: true }

const own = <T>(o: Readonly<Record<string, T>>, k: string): T | undefined => (Object.hasOwn(o, k) ? o[k] : undefined);

function conflictLetters(e: IndexEntry): [string, string] {
  if (e.ours && e.theirs) return e.base ? ["U", "U"] : ["A", "A"];
  if (e.ours) return e.base ? ["U", "D"] : ["A", "U"];
  if (e.theirs) return e.base ? ["D", "U"] : ["U", "A"];
  return ["D", "D"];
}

// What differs between HEAD, the index and the working folder, in the order git lists it.
export function changes(w: World, name: string = w.me): Change[] {
  const repo = w.repos[name];
  const work = repo.work;
  if (!work) return [];
  const head = filesAt(w.objects, headId(repo));
  const out: Change[] = [];
  for (const path of [...new Set([...Object.keys(head), ...Object.keys(work.index)])].sort(byteOrder)) {
    const entry = own(work.index, path);
    if (entry && !entry.id) { const [x, y] = conflictLetters(entry); out.push({ path, x, y, unmerged: true }); continue; }
    const inHead = own(head, path);
    const file = own(work.files, path);
    let x = " ", y = " ";
    if (!entry) x = "D";
    else if (inHead === undefined) x = "A";
    else if (entry.id !== inHead) x = "M";
    if (entry) {
      if (file === undefined) y = "D";
      else if (file !== blobText(w.objects, entry.id!)) y = "M";
    }
    if (x !== " " || y !== " ") out.push({ path, x, y });
  }
  // A folder with no tracked file in it shows once, as "folder/".
  const tracked = Object.keys(work.index);
  const seen = new Set<string>();
  for (const path of Object.keys(work.files).sort(byteOrder)) {
    if (Object.hasOwn(work.index, path)) continue;
    const parts = path.split("/");
    let shown = path;
    for (let i = 1; i < parts.length; i++) {
      const folder = parts.slice(0, i).join("/") + "/";
      if (!tracked.some((t) => t.startsWith(folder))) { shown = folder; break; }
    }
    if (seen.has(shown)) continue;
    seen.add(shown);
    out.push({ path: shown, x: "?", y: "?" });
  }
  return out;
}
