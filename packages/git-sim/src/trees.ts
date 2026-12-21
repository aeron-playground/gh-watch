import { fail, type Ctx } from "./cli.ts";
import { splitLines } from "./difflines.ts";
import { merge3 } from "./merge3.ts";
import { blobText, byteOrder, filesAt, putBlob } from "./objects.ts";
import type { IndexEntry } from "./world.ts";

type Files = Readonly<Record<string, string>>;

// What stops a move: changed files, untracked files, and folders with untracked files in them.
export interface Blocked { local: string[]; untracked: string[]; removed: string[]; dirs: string[] } // removed: untracked files the move would delete

const own = <T>(o: Readonly<Record<string, T>>, k: string): T | undefined => (Object.hasOwn(o, k) ? o[k] : undefined);
const inside = (a: string, b: string) => a.startsWith(b + "/");

// Takes the index and the working files from commit `from` to commit `to`.
// A file that is the same in both commits keeps its local changes.
// In "safe" mode, a file that would lose work blocks the move, and then nothing changes.
export function moveFiles(ctx: Ctx, from: string, to: string, mode: Mode): Blocked | null {
  return moveTrees(ctx, filesAt(ctx.world.objects, from), filesAt(ctx.world.objects, to), mode);
}

// The same move, between two lists of files (path to blob id).
export type Mode = "safe" | "reset" | "force"; // "reset" is "force" that stops at an untracked file, like rebase --abort
export function moveTrees(ctx: Ctx, was: Files, next: Files, mode: Mode): Blocked | null {
  const store = ctx.world.objects;
  const { files, index } = ctx.work;
  const blocked: Blocked = { local: [], untracked: [], removed: [], dirs: [] };
  const writes: [string, string | null][] = [];
  for (const p of [...new Set([...Object.keys(was), ...Object.keys(next), ...Object.keys(index)])].sort(byteOrder)) {
    const h = own(was, p), m = own(next, p), e = own(index, p);
    if (mode !== "safe") {
      if (!e && m === undefined) continue; // like git reset, it only removes files the index has
      if (mode === "reset" && !e && own(files, p) !== undefined) blocked.untracked.push(p);
      else writes.push([p, m ?? null]);
      continue;
    }
    if (h === m) continue;
    const staged = e ? e.id ?? "conflict" : undefined;
    if (staged === m) {
      if (m === undefined && h !== undefined && own(files, p) !== undefined) blocked.removed.push(p); // git counts it as HEAD's
      continue;
    }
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
  const drop: string[] = [];
  for (const [p, id] of writes) {
    if (id === null) continue;
    for (const k of kept) {
      if (!inside(p, k) && !inside(k, p)) continue;
      if (mode === "force" || (mode === "reset" && Object.hasOwn(index, k))) { drop.push(k); continue; }
      if (Object.hasOwn(index, k)) blocked.local.push(k);
      else if (inside(p, k)) blocked.untracked.push(k);
      else blocked.dirs.push(p);
    }
  }
  if (blocked.local.length || blocked.untracked.length || blocked.removed.length || blocked.dirs.length) {
    const tidy = (list: string[]) => [...new Set(list)].sort(byteOrder);
    return { local: tidy(blocked.local), untracked: tidy(blocked.untracked), removed: tidy(blocked.removed), dirs: tidy(blocked.dirs) };
  }
  for (const k of drop) { delete files[k]; delete index[k]; }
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
  if (b.removed.length) {
    out.push(`error: The following untracked working tree files would be removed by ${verb}:`, ...b.removed.map((p) => "\t" + p),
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

// Paths in the index that are still in conflict, in git's order.
export function unmergedPaths(ctx: Ctx): string[] {
  return Object.keys(ctx.work.index).filter((p) => !ctx.work.index[p].id).sort(byteOrder);
}

// Paths whose staged version differs from a commit, in git's order.
export function stagedPaths(ctx: Ctx, commit: string): string[] {
  const tree = filesAt(ctx.world.objects, commit);
  const { index } = ctx.work;
  return [...new Set([...Object.keys(tree), ...Object.keys(index)])].sort(byteOrder).filter((p) => {
    const e = own(index, p);
    return (e ? e.id ?? "conflict" : undefined) !== own(tree, p);
  });
}

export interface Merged { conflicts: string[]; said: string[] } // said: git's "Auto-merging" and "CONFLICT" lines

// Three-way merge of three commits' files into the index and the working files.
export function mergeInto(ctx: Ctx, base: string | null, ours: string, theirs: string | null, names: { ours: string; theirs: string }): Merged | { blocked: Blocked } {
  const store = ctx.world.objects;
  const files = (id: string | null): Files => (id ? filesAt(store, id) : {}); // no commit means no files, as when reverting the first commit
  return mergeFiles(ctx, files(base), filesAt(store, ours), files(theirs), names);
}

// The same merge, from three file lists, because "git stash apply" merges into the index.
export function mergeFiles(ctx: Ctx, B: Files, O: Files, T: Files, names: { ours: string; theirs: string }): Merged | { blocked: Blocked } {
  const store = ctx.world.objects;
  const result: Record<string, string> = {};
  const stages: Record<string, IndexEntry> = {};
  const said: string[] = [];
  const lines = (id: string | undefined) => (id ? splitLines(blobText(store, id)) : []);
  for (const p of [...new Set([...Object.keys(B), ...Object.keys(O), ...Object.keys(T)])].sort(byteOrder)) {
    const b = own(B, p), o = own(O, p), t = own(T, p);
    let r: string | undefined;
    if (o === t || b === t) r = o; // nothing to do, or only our side changed it
    else if (b === o) r = t; // only their side changed it
    else if (o && t) {
      said.push(`Auto-merging ${p}`);
      const m = merge3(lines(b), lines(o), lines(t), names.ours, names.theirs);
      r = putBlob(store, m.lines.map((l) => l + "\n").join(""));
      if (m.conflicts) {
        said.push(`CONFLICT (${b ? "content" : "add/add"}): Merge conflict in ${p}`);
        stages[p] = b ? { base: b, ours: o, theirs: t } : { ours: o, theirs: t };
      }
    } else {
      // One side deleted the file and the other changed it. The changed file stays.
      const [gone, kept] = o ? [names.theirs, names.ours] : [names.ours, names.theirs];
      said.push(`CONFLICT (modify/delete): ${p} deleted in ${gone} and modified in ${kept}.  Version ${kept} of ${p} left in tree.`);
      stages[p] = o ? { base: b, ours: o } : { base: b, theirs: t };
      r = o ?? t;
    }
    if (r) result[p] = r;
  }
  for (const p of Object.keys(result)) {
    for (let cut = p.indexOf("/"); cut >= 0; cut = p.indexOf("/", cut + 1)) {
      const folder = p.slice(0, cut);
      if (Object.hasOwn(result, folder)) fail("sim.not-supported", 2, `The simulator cannot join these two histories. "${folder}" is a file on one side and a folder on the other.`);
    }
  }
  const blocked = moveTrees(ctx, O, result, "safe");
  if (blocked) return { blocked }; // nothing has changed yet
  for (const p of Object.keys(stages)) ctx.work.index[p] = stages[p];
  return { conflicts: Object.keys(stages).sort(byteOrder), said };
}

// What "git reset --merge" does: the index goes back to a commit, and files you changed but did not stage stay.
// Returns git's error line when a file would lose work, and then nothing changes.
export function undoStaged(ctx: Ctx, commit: string): string | null {
  const store = ctx.world.objects;
  const tree = filesAt(store, commit);
  const { files, index } = ctx.work;
  const writes: [string, string | undefined][] = [];
  for (const p of [...new Set([...Object.keys(tree), ...Object.keys(index)])].sort(byteOrder)) {
    const want = own(tree, p), e = own(index, p), w = own(files, p);
    if (e && e.id && e.id === want) continue; // a path in conflict has no id, and is never already right
    if (e && e.id && w !== undefined && w !== blobText(store, e.id)) return `error: Entry '${p}' not uptodate. Cannot merge.`;
    if (!e && w !== undefined) return `error: Untracked working tree file '${p}' would be overwritten by merge.`;
    writes.push([p, want]);
  }
  for (const [p, id] of writes) {
    if (id === undefined) { delete files[p]; delete index[p]; continue; }
    files[p] = blobText(store, id);
    index[p] = { id };
  }
  return null;
}
