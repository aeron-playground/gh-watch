import { fail, parseArgs, type Ctx, type Line } from "../cli.ts";
import { combinedDiff } from "../combined.ts";
import { hunkText, splitLines } from "../difflines.ts";
import { blobId, blobText, byteOrder, filesAt } from "../objects.ts";
import { matchPaths } from "../paths.ts";
import { headId, short } from "../refs.ts";
import { revsAndPaths } from "../revs.ts";

const line = (text: string, tone?: "added" | "removed" | "dim"): Line => ({ kind: "out", spans: [tone ? { text, tone } : { text }] });

// One "diff --git" block for a file. null means the file is not there on that side.
export function fileDiff(ctx: Ctx, path: string, a: string | null, b: string | null): Line[] {
  if (a === b) return [];
  const store = ctx.world.objects;
  const idA = a === null ? "0000000" : short(store, blobId(a)), idB = b === null ? "0000000" : short(store, blobId(b));
  const out = [line(`diff --git a/${path} b/${path}`)];
  if (a === null) out.push(line("new file mode 100644"));
  if (b === null) out.push(line("deleted file mode 100644"));
  out.push(line(`index ${idA}..${idB}${a !== null && b !== null ? " 100644" : ""}`));
  const hunks = hunkText(splitLines(a ?? ""), splitLines(b ?? ""));
  if (!hunks.length) return out;
  out.push(line(a === null ? "--- /dev/null" : `--- a/${path}`), line(b === null ? "+++ /dev/null" : `+++ b/${path}`));
  for (const h of hunks) out.push(line(h, h[0] === "+" ? "added" : h[0] === "-" ? "removed" : h[0] === "@" ? "dim" : undefined));
  return out;
}

// The "diff --cc" block of a file in conflict that both sides still have.
function conflictDiff(ctx: Ctx, path: string, ours: string, theirs: string): Line[] {
  const store = ctx.world.objects, now = Object.hasOwn(ctx.work.files, path) ? ctx.work.files[path] : null;
  const head = [`diff --cc ${path}`, `index ${short(store, ours)},${short(store, theirs)}..0000000`];
  if (now === null) return [...head, "deleted file mode 100644,100644", `--- a/${path}`, "+++ /dev/null"].map((l) => line(l));
  const parts = combinedDiff(blobText(store, ours), blobText(store, theirs), now);
  return [...[...head, `--- a/${path}`, `+++ b/${path}`].map((l) => line(l)), ...parts.map((l) => line(l, l[0] === "@" ? "dim" : /^ ?\+/.test(l) ? "added" : /^ ?-/.test(l) ? "removed" : undefined))];
}

type Side = Record<string, string | null>; // path -> text, or null for a path in conflict

function treeSide(ctx: Ctx, commit: string): Side {
  const files = filesAt(ctx.world.objects, commit);
  const out: Side = {};
  for (const p of Object.keys(files)) out[p] = blobText(ctx.world.objects, files[p]);
  return out;
}

function indexSide(ctx: Ctx): Side {
  const out: Side = {};
  for (const p of Object.keys(ctx.work.index)) { const id = ctx.work.index[p].id; out[p] = id ? blobText(ctx.world.objects, id) : null; }
  return out;
}

// The working files that git tracks. With marked, a path in conflict shows as one.
function workSide(ctx: Ctx, marked = true): Side {
  const out: Side = {};
  for (const p of Object.keys(ctx.work.index)) {
    if (marked && !ctx.work.index[p].id) out[p] = null;
    else if (Object.hasOwn(ctx.work.files, p)) out[p] = ctx.work.files[p];
  }
  return out;
}

// Prints the difference between two sides, for the paths asked for. With both, a file in conflict shows its two sides.
export function printDiff(ctx: Ctx, from: Side, to: Side, specs: string[], both = false): void {
  let paths = [...new Set([...Object.keys(from), ...Object.keys(to)])];
  if (specs.length) { const picked = new Set(specs.flatMap((s) => matchPaths(s, paths))); paths = paths.filter((p) => picked.has(p)); }
  const sides = (p: string) => (both && ctx.work.index[p]) || {}, twoSided = (p: string) => !!(sides(p).ours && sides(p).theirs);
  paths.sort(byteOrder);
  for (const p of paths.filter(twoSided)) for (const l of conflictDiff(ctx, p, sides(p).ours!, sides(p).theirs!)) ctx.out(l.spans); // git prints these before all others
  for (const p of paths) {
    if (twoSided(p)) continue;
    let a = Object.hasOwn(from, p) ? from[p] : undefined, b = Object.hasOwn(to, p) ? to[p] : undefined;
    if (a === null || b === null) {
      ctx.out(`* Unmerged path ${p}`);
      const { ours } = sides(p);
      if (!ours) continue;
      a = blobText(ctx.world.objects, ours); // git also compares the file with your side
      b = Object.hasOwn(ctx.work.files, p) ? ctx.work.files[p] : null;
      if (a === b) continue;
    }
    for (const l of fileDiff(ctx, p, a ?? null, b ?? null)) ctx.out(l.spans);
  }
}

export function diff(ctx: Ctx, argv: string[]): void {
  const { opts, args, paths } = parseArgs(argv, { "--staged": "flag", "--cached": "flag" }, { "--cached": "--staged" });
  const { revs, files } = revsAndPaths(ctx, args, paths);
  const ids = revs.flatMap((r) => (r.from ? [r.from, r.to] : [r.to]));
  if (ids.length > 2 || (ids.length === 2 && opts["--staged"])) fail("sim.not-supported", 2, "The simulator compares two things at a time in git diff.");
  if (opts["--staged"]) return printDiff(ctx, treeSide(ctx, ids[0] ?? headId(ctx.repo)), indexSide(ctx), files);
  if (ids.length === 2) return printDiff(ctx, treeSide(ctx, ids[0]), treeSide(ctx, ids[1]), files);
  if (ids.length === 1) return printDiff(ctx, treeSide(ctx, ids[0]), workSide(ctx, false), files); // against a commit, git diffs a conflict as text
  printDiff(ctx, indexSide(ctx), workSide(ctx), files, true);
}
