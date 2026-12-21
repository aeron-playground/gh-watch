import { fail, parseArgs, type Args, type Ctx, type Span } from "../cli.ts";
import { commitAt, filesAt, blobText } from "../objects.ts";
import { headBranch, headId, labelId, short } from "../refs.ts";
import { revsAndPaths, walk } from "../revs.ts";
import { dateText, subjectOf } from "../text.ts";
import { NO_ID } from "../world.ts";
import { printDiff } from "./diff.ts";

// The names in brackets after a commit: " (HEAD -> main, topic)". Empty when no name points at it.
export function decoration(ctx: Ctx, id: string): Span[] {
  const repo = ctx.repo;
  const current = headBranch(repo);
  const names: Span[][] = [];
  if (headId(repo) === id) {
    names.push(current ? [{ text: "HEAD", tone: "head" }, { text: " -> " }, { text: current, tone: "branch" }] : [{ text: "HEAD", tone: "head" }]);
  }
  // Git lists the other names from last to first. refs/stash sorts after the branches.
  if (repo.work && repo.work.stash[0] === id) names.push([{ text: "refs/stash", tone: "stash" }]);
  for (const ref of [...Object.keys(repo.refs), ...Object.keys(repo.sym ?? {})].sort().reverse()) {
    if (labelId(repo, ref) !== id || ref === repo.head) continue;
    if (ref.startsWith("refs/heads/")) names.push([{ text: ref.slice(11), tone: "branch" }]);
    else if (ref.startsWith("refs/remotes/")) names.push([{ text: ref.slice(13), tone: "remote" }]);
  }
  if (!names.length) return [];
  const out: Span[] = [{ text: " (" }];
  names.forEach((n, i) => { if (i) out.push({ text: ", " }); out.push(...n); });
  out.push({ text: ")" });
  return out;
}

// Joins plain spans that sit next to each other, so the page gets fewer pieces.
export function tidy(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of spans) {
    const last = out[out.length - 1];
    if (last && !last.tone && !s.tone) last.text += s.text; else out.push({ ...s });
  }
  return out;
}

// Git shows a tab in a message as spaces up to the next column that is a multiple of 8.
function untab(line: string): string {
  let out = "";
  for (const ch of line) out += ch === "\t" ? " ".repeat(8 - (out.length % 8)) : ch;
  return out;
}

function entry(ctx: Ctx, id: string): void {
  const store = ctx.world.objects;
  const c = commitAt(store, id);
  ctx.out(tidy([{ text: `commit ${id}`, tone: "dim" }, ...decoration(ctx, id)]));
  if (c.parents.length > 1) ctx.out(`Merge: ${c.parents.map((p) => short(store, p)).join(" ")}`);
  ctx.out(`Author: ${c.author.name} <${c.author.email}>`);
  ctx.out(`Date:   ${dateText(c.author.time)}`);
  ctx.out("");
  for (const l of c.message.replace(/\n$/, "").split("\n")) ctx.out("    " + untab(l));
}

export const oneLine = (ctx: Ctx, id: string): Span[] =>
  tidy([{ text: short(ctx.world.objects, id), tone: "dim" }, ...decoration(ctx, id), { text: " " + subjectOf(commitAt(ctx.world.objects, id).message) }]);

// Reads -n. Returns Infinity when it was not given.
function limit(a: Args): number {
  const given = a.opts["-n"];
  if (!Array.isArray(given)) return Infinity;
  const text = given[given.length - 1];
  if (!/^-?\d+$/.test(text)) fail("git.not-a-number", 128, `fatal: '${text}': not an integer`);
  const n = Number(text);
  return n < 0 ? Infinity : n;
}

export function log(ctx: Ctx, argv: string[]): void {
  const a = parseArgs(argv, { "--oneline": "flag", "-n": "value", "--max-count": "value", "--all": "flag", "--graph": "flag" }, { "--max-count": "-n" });
  if (a.opts["--graph"]) fail("sim.not-yet", 2, 'The simulator does not have "git log --graph" yet.');
  const max = limit(a);
  const { revs, files } = revsAndPaths(ctx, a.args, a.paths);
  if (files.length) fail("sim.not-supported", 2, "The simulator shows the history of the whole project, not of single files.");
  if (revs.length > 1) fail("sim.not-supported", 2, "The simulator takes one revision or one a..b range in git log.");
  const tips = revs.length ? [revs[0].to] : [headId(ctx.repo)];
  if (a.opts["--all"]) tips.push(...Object.keys(ctx.repo.refs).sort().map((r) => ctx.repo.refs[r]), ...ctx.work.stash.slice(0, 1), headId(ctx.repo));
  const ids = walk(ctx.world.objects, tips, revs.length && revs[0].from ? [revs[0].from] : []).slice(0, max);
  ids.forEach((id, i) => {
    if (a.opts["--oneline"]) { ctx.out(oneLine(ctx, id)); return; }
    if (i) ctx.out("");
    entry(ctx, id);
  });
}

export function show(ctx: Ctx, argv: string[]): void {
  const a = parseArgs(argv, {});
  const { revs, files } = revsAndPaths(ctx, a.args, a.paths);
  if (files.length || revs.length > 1 || (revs.length && revs[0].from)) fail("sim.not-supported", 2, "The simulator shows one commit at a time: git show <commit>");
  const store = ctx.world.objects;
  const id = revs.length ? revs[0].to : headId(ctx.repo);
  const c = commitAt(store, id);
  entry(ctx, id);
  if (c.parents.length > 1) return;
  const side = (commit: string | undefined) => {
    const out: Record<string, string> = {};
    if (commit) { const f = filesAt(store, commit); for (const p of Object.keys(f)) out[p] = blobText(store, f[p]); }
    return out;
  };
  const from = side(c.parents[0]), to = side(id);
  if (c.tree === (c.parents[0] ? commitAt(store, c.parents[0]).tree : "")) return;
  ctx.out("");
  printDiff(ctx, from, to, []);
}

export function reflog(ctx: Ctx, argv: string[]): void {
  const a = parseArgs(argv, { "-n": "value", "--max-count": "value" }, { "--max-count": "-n" });
  if (a.args.length || a.paths) fail("sim.not-supported", 2, "The simulator shows the reflog of HEAD: git reflog");
  const max = limit(a);
  // A branch rename leaves one entry that points nowhere. Git keeps its number but does not show it.
  ctx.work.reflog.map((e, i) => ({ e, i })).filter(({ e }) => e.to !== NO_ID).slice(0, max).forEach(({ e, i }) =>
    ctx.out(tidy([{ text: short(ctx.world.objects, e.to), tone: "dim" }, ...decoration(ctx, e.to), { text: ` HEAD@{${i}}: ${e.text}` }])));
}
