import { fail, parseArgs, type Ctx } from "../cli.ts";
import { blobText, filesAt, putBlob } from "../objects.ts";
import { isTop, matchPaths } from "../paths.ts";
import { headId } from "../refs.ts";

// Puts the working version of one path into the index. A missing file is staged as a deletion.
export function stage(ctx: Ctx, path: string): void {
  const { files, index } = ctx.work;
  if (Object.hasOwn(files, path)) index[path] = { id: putBlob(ctx.world.objects, files[path]) };
  else delete index[path];
}

export function add(ctx: Ctx, argv: string[]): void {
  const { opts, args, paths } = parseArgs(argv, { "-A": "flag", "--all": "flag" }, { "--all": "-A" });
  const specs = [...args, ...(paths ?? [])];
  if (!specs.length && !opts["-A"]) { ctx.err("Nothing specified, nothing added."); return; }
  const known = [...new Set([...Object.keys(ctx.work.files), ...Object.keys(ctx.work.index)])];
  const picked = new Set<string>(specs.length ? [] : known);
  for (const spec of specs) {
    const hit = matchPaths(spec, known);
    if (!hit.length && !isTop(spec)) fail("add.no-match", 128, `fatal: pathspec '${spec}' did not match any files`); // the top folder always exists
    for (const p of hit) picked.add(p);
  }
  for (const p of picked) stage(ctx, p);
}

export const SIDES = { "--ours": "flag", "--theirs": "flag" } as const;
export type Side = "ours" | "theirs";
export const sideOf = (argv: string[]): Side | undefined => argv.filter((x) => Object.hasOwn(SIDES, x)).at(-1)?.slice(2) as Side | undefined; // like git, the last one counts
type Cmd = "checkout" | "restore"; // the first word of the error's name

export function pick(specs: string[], known: string[], cmd: Cmd): string[] {
  const hits = specs.map((spec) => matchPaths(spec, known)), lost = specs.filter((_, i) => !hits[i].length);
  if (lost.length) fail(`${cmd}.no-match`, 1, ...lost.map((spec) => `error: pathspec '${spec}' did not match any file(s) known to git`));
  return [...new Set(hits.flat())].sort();
}

// Copies files back from the index, and says how many changed. side: which version of a file in conflict.
export function fromIndex(ctx: Ctx, specs: string[], cmd: Cmd, side?: Side): number {
  const { files, index } = ctx.work, picked = pick(specs, Object.keys(index), cmd);
  const idOf = (p: string) => index[p].id ?? (side && index[p][side]);
  const none = side && cmd === "restore" ? [] : picked.filter((p) => !idOf(p)); // restore deletes a file that this side deleted
  if (none.length) fail(side ? "checkout.no-side" : `${cmd}.unmerged`, 1, ...none.map((p) => `error: path '${p}' ${side ? `does not have ${side === "ours" ? "our" : "their"} version` : "is unmerged"}`));
  let count = 0;
  for (const p of picked) {
    const id = idOf(p), had = Object.hasOwn(files, p) ? files[p] : undefined, text = id && blobText(ctx.world.objects, id);
    if (had === text) continue;
    if (text === undefined) delete files[p]; else files[p] = text;
    count++;
  }
  return count;
}

export function restore(ctx: Ctx, argv: string[]): void {
  const { opts, args, paths } = parseArgs(argv, { "--staged": "flag", "-S": "flag", ...SIDES }, { "-S": "--staged" });
  const specs = [...args, ...(paths ?? [])], side = sideOf(argv);
  if (!specs.length) fail("restore.no-paths", 128, "fatal: you must specify path(s) to restore");
  if (!opts["--staged"]) return void fromIndex(ctx, specs, "restore", side);
  if (side) fail("checkout.side", 128, "fatal: '--ours' or '--theirs' cannot be used with --staged");
  const { index } = ctx.work, head = filesAt(ctx.world.objects, headId(ctx.repo));
  const picked = pick(specs, [...new Set([...Object.keys(index), ...Object.keys(head)])], "restore");
  // A file in conflict that HEAD lacks has nothing to go back to, so git stops before it changes anything.
  const stuck = picked.filter((p) => !index[p]?.id && !Object.hasOwn(head, p));
  if (stuck.length) fail("restore.unmerged", 1, ...stuck.map((p) => `error: path '${p}' is unmerged`));
  for (const p of picked) if (Object.hasOwn(head, p)) index[p] = { id: head[p] }; else delete index[p];
}
