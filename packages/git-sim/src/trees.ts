import type { Ctx } from "./cli.ts";
import { blobText, byteOrder, filesAt } from "./objects.ts";

// What stops a move: changed files, untracked files, and folders with untracked files in them.
export interface Blocked { local: string[]; untracked: string[]; dirs: string[] }

const own = <T>(o: Readonly<Record<string, T>>, k: string): T | undefined => (Object.hasOwn(o, k) ? o[k] : undefined);
const inside = (a: string, b: string) => a.startsWith(b + "/");

// Takes the index and the working files from commit `from` to commit `to`.
// A file that is the same in both commits keeps its local changes.
// In "safe" mode, a file that would lose work blocks the move, and then nothing changes.
export function moveFiles(ctx: Ctx, from: string, to: string, mode: "safe" | "force"): Blocked | null {
  const store = ctx.world.objects;
  const was = filesAt(store, from), next = filesAt(store, to);
  const { files, index } = ctx.work;
  const blocked: Blocked = { local: [], untracked: [], dirs: [] };
  const writes: [string, string | null][] = [];
  for (const p of [...new Set([...Object.keys(was), ...Object.keys(next), ...Object.keys(index)])].sort(byteOrder)) {
    const h = own(was, p), m = own(next, p), e = own(index, p);
    if (mode === "force") { writes.push([p, m ?? null]); continue; }
    if (h === m) continue;
    const staged = e ? e.id ?? "conflict" : undefined;
    if (staged === m) continue;
    if (staged !== h) { blocked.local.push(p); continue; }
    const w = own(files, p);
    if (e) {
      if (w !== undefined && w !== blobText(store, e.id!)) { blocked.local.push(p); continue; }
    } else if (w !== undefined) { blocked.untracked.push(p); continue; }
    writes.push([p, m ?? null]);
  }
  // A new file cannot land where a kept file or folder is in the way.
  const going = new Set(writes.filter(([, id]) => id === null).map(([p]) => p));
  const kept = [...new Set([...Object.keys(files), ...Object.keys(index)])].filter((k) => !going.has(k));
  for (const [p, id] of writes) {
    if (id === null) continue;
    for (const k of kept) {
      if (!inside(p, k) && !inside(k, p)) continue;
      if (mode === "force") { delete files[k]; delete index[k]; continue; }
      if (Object.hasOwn(index, k)) blocked.local.push(k);
      else if (inside(p, k)) blocked.untracked.push(k);
      else blocked.dirs.push(p);
    }
  }
  if (blocked.local.length || blocked.untracked.length || blocked.dirs.length) {
    const tidy = (list: string[]) => [...new Set(list)].sort(byteOrder);
    return { local: tidy(blocked.local), untracked: tidy(blocked.untracked), dirs: tidy(blocked.dirs) };
  }
  for (const [p, id] of writes) {
    if (id === null) { delete files[p]; delete index[p]; continue; }
    files[p] = blobText(store, id);
    index[p] = { id };
  }
  return null;
}

// Git's words when a move is blocked. `verb` is the command, `act` is what the learner wanted to do.
export function blockedLines(b: Blocked, verb: string, act: string): string[] {
  const out: string[] = [];
  if (b.local.length) {
    out.push(`error: Your local changes to the following files would be overwritten by ${verb}:`, ...b.local.map((p) => "\t" + p),
      `Please commit your changes or stash them before you ${act}.`);
  }
  if (b.dirs.length) out.push("error: Updating the following directories would lose untracked files in them:", ...b.dirs.map((p) => "\t" + p), "");
  if (b.untracked.length) {
    out.push(`error: The following untracked working tree files would be overwritten by ${verb}:`, ...b.untracked.map((p) => "\t" + p),
      `Please move or remove them before you ${act}.`);
  }
  out.push("Aborting");
  return out;
}

// One line per file that differs from HEAD, as git lists them after a switch: "M\tREADME.md".
export function localChanges(ctx: Ctx, head: string): string[] {
  const store = ctx.world.objects;
  const tree = filesAt(store, head);
  const { files, index } = ctx.work;
  const out: string[] = [];
  for (const p of [...new Set([...Object.keys(tree), ...Object.keys(index)])].sort(byteOrder)) {
    const h = own(tree, p), e = own(index, p), w = own(files, p);
    let letter = "";
    if (!e) letter = "D";
    else if (!e.id) letter = "U";
    else if (h === undefined) letter = w === undefined ? "" : "A";
    else if (w === undefined) letter = "D";
    else if (e.id !== h || w !== blobText(store, e.id)) letter = "M";
    if (letter) out.push(`${letter}\t${p}`);
  }
  return out;
}
