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

export function restore(ctx: Ctx, argv: string[]): void {
  const { opts, args, paths } = parseArgs(argv, { "--staged": "flag", "-S": "flag" }, { "-S": "--staged" });
  const specs = [...args, ...(paths ?? [])];
  if (!specs.length) fail("restore.no-paths", 128, "fatal: you must specify path(s) to restore");
  const { files, index } = ctx.work;
  const head = filesAt(ctx.world.objects, headId(ctx.repo));
  const known = opts["--staged"] ? [...new Set([...Object.keys(index), ...Object.keys(head)])] : Object.keys(index);
  const picked = new Set<string>();
  for (const spec of specs) {
    const hit = matchPaths(spec, known);
    if (!hit.length) fail("restore.no-match", 1, `error: pathspec '${spec}' did not match any file(s) known to git`);
    for (const p of hit) picked.add(p);
  }
  // A file in conflict that HEAD lacks has nothing to go back to, so git stops before it changes anything.
  const stuck = opts["--staged"] ? [...picked].filter((p) => !index[p]?.id && !Object.hasOwn(head, p)) : [];
  if (stuck.length) fail("restore.unmerged", 1, ...stuck.map((p) => `error: path '${p}' is unmerged`));
  for (const p of picked) {
    if (opts["--staged"]) {
      if (Object.hasOwn(head, p)) index[p] = { id: head[p] }; else delete index[p];
      continue;
    }
    const id = index[p].id;
    if (!id) fail("restore.unmerged", 1, `error: path '${p}' is unmerged`);
    files[p] = blobText(ctx.world.objects, id);
  }
}
