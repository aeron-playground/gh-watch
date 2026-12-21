import { fail, parseArgs, type Ctx } from "../cli.ts";
import { byteOrder } from "../objects.ts";
import { branchNameProblem, setRef } from "../refs.ts";

const remotesOf = (ctx: Ctx) => ctx.repo.remotes ?? {};

function checkName(name: string): void {
  const problem = branchNameProblem(name);
  if (problem === "git") fail("remote.bad-name", 128, `fatal: '${name}' is not a valid remote name`);
  if (problem === "sim") fail("sim.not-supported", 2, `The simulator takes remote names made of letters, digits, dot, dash and underscore. "${name}" has something else.`);
}

function mustExist(ctx: Ctx, name: string): void {
  if (!Object.hasOwn(remotesOf(ctx), name)) fail("remote.missing", 2, `error: No such remote: '${name}'`);
}

// Moves or drops every label under refs/remotes/<from>/, the symbolic ones too.
function relabel(ctx: Ctx, from: string, to: string | null): void {
  const pre = `refs/remotes/${from}/`, now = (full: string) => (to === null ? null : `refs/remotes/${to}/${full.slice(pre.length)}`);
  for (const full of Object.keys(ctx.repo.refs).filter((f) => f.startsWith(pre))) {
    const id = ctx.repo.refs[full], next = now(full);
    setRef(ctx, full, null);
    if (next) setRef(ctx, next, id);
  }
  const sym: Record<string, string> = {};
  for (const [name, target] of Object.entries(ctx.repo.sym ?? {})) {
    if (!name.startsWith(pre)) { sym[name] = target; continue; }
    const next = now(name);
    if (next) sym[next] = target.startsWith(pre) ? now(target)! : target;
  }
  ctx.repo.sym = sym;
  // Branches that followed the remote follow the new name, or nothing.
  const track = { ...ctx.repo.track };
  for (const [branch, t] of Object.entries(track)) {
    if (t.remote !== from) continue;
    if (to === null) delete track[branch]; else track[branch] = { ...t, remote: to };
  }
  ctx.repo.track = track;
}

export function remote(ctx: Ctx, argv: string[]): void {
  const [sub, ...rest] = argv;
  if (sub === undefined || sub === "-v" || sub === "--verbose") {
    if (rest.length) fail("sim.not-supported", 2, "Type git remote or git remote -v.");
    const all = remotesOf(ctx);
    for (const name of Object.keys(all).sort(byteOrder)) {
      if (!sub) { ctx.out(name); continue; }
      ctx.out(`${name}\t${all[name]} (fetch)`);
      ctx.out(`${name}\t${all[name]} (push)`);
    }
    return;
  }
  if (sub === "add") {
    const { args } = parseArgs(rest, {});
    if (args.length !== 2) fail("sim.not-supported", 2, "Give a name and an address: git remote add upstream https://github.com/lumen-dev/lumen.git");
    const [name, url] = args;
    checkName(name);
    if (Object.hasOwn(remotesOf(ctx), name)) fail("remote.exists", 3, `error: remote ${name} already exists.`);
    ctx.repo.remotes = { ...remotesOf(ctx), [name]: url };
    return;
  }
  if (sub === "remove" || sub === "rm") {
    const { args } = parseArgs(rest, {});
    if (args.length !== 1) fail("sim.not-supported", 2, "Name one remote: git remote remove <name>");
    mustExist(ctx, args[0]);
    const { [args[0]]: _, ...left } = remotesOf(ctx);
    ctx.repo.remotes = left;
    relabel(ctx, args[0], null);
    return;
  }
  if (sub === "rename") {
    const { args } = parseArgs(rest, {});
    if (args.length !== 2) fail("sim.not-supported", 2, "Give the old name and the new one: git remote rename <old> <new>");
    const [from, to] = args;
    mustExist(ctx, from);
    checkName(to);
    if (Object.hasOwn(remotesOf(ctx), to)) fail("remote.exists", 3, `error: remote ${to} already exists.`);
    const { [from]: url, ...left } = remotesOf(ctx);
    ctx.repo.remotes = { ...left, [to]: url };
    relabel(ctx, from, to);
    return;
  }
  fail("sim.not-yet", 2, `The simulator does not have "git remote ${sub}" yet. It knows git remote, -v, add, remove and rename.`);
}
