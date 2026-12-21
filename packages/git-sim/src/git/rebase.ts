import { fail, parseArgs, type Ctx } from "../cli.ts";
import { EMPTY_TREE, commitAt, type Store } from "../objects.ts";
import { isRebase, reportOp, type RebaseOp } from "../ops.ts";
import { headBranch, headId, indexTree, makeCommit, moveHead, setHead, setRef, short } from "../refs.ts";
import { shortLabel, trackOf } from "../track.ts";
import { find, mergeBases, walk } from "../revs.ts";
import { changes } from "../status.ts";
import { firstLine, subjectOf } from "../text.ts";
import { blockedLines, mergeInto, moveFiles, stagedPaths, unmergedPaths } from "../trees.ts";
import { commitSummary } from "./commit.ts";
import { patchKey } from "./pick.ts";

type Pairs = [string, string][];

const MODES = ["--continue", "--skip", "--abort", "--quit"];

const IN_PROGRESS = [
  "fatal: It seems that there is already a rebase-merge directory, and",
  "I wonder if you are in the middle of another rebase.  If that is the",
  "case, please try",
  "\tgit rebase (--continue | --abort | --skip)",
  "If that is not the case, please",
  '\trm -fr ".git/rebase-merge"',
  "and run me again.  I am stopping in case you still have something",
  "valuable there.",
];

const UNTRACKED = "A file that git does not track is in the way of this rebase. Move it away, then try again.";

// Git uses the label the branch follows here. The simulator learns that with git pull.
function notYetUpstream(ctx: Ctx, cmd: string): void {
  const branch = headBranch(ctx.repo), t = branch ? trackOf(ctx.repo, branch) : null;
  if (t) fail("sim.not-yet", 2, `The simulator does not have "git ${cmd}" with no branch yet. Name it: git ${cmd} ${shortLabel(t.label)}`);
}

// What git prints when "git rebase" has no word and the branch has no upstream to fall back on.
function noUpstream(ctx: Ctx, branch: string | null): number {
  const lines = branch
    ? ["There is no tracking information for the current branch."]
    : ["You are not currently on a branch."];
  lines.push("Please specify which branch you want to rebase against.", "See git-rebase(1) for details.", "", "    git rebase '<branch>'", "");
  if (branch) lines.push("If you wish to set tracking information for this branch you can do so with:", "", `    git branch --set-upstream-to=<remote>/<branch> ${branch.slice(11)}`);
  for (const l of lines) ctx.out(l);
  return ctx.stop("rebase.no-upstream", 1);
}

// Unstaged and staged changes, as git checks them. A file in conflict counts as both.
export function dirt(ctx: Ctx): { unstaged: boolean; staged: boolean } {
  const list = changes(ctx.world, ctx.name);
  return {
    unstaged: list.some((c) => c.unmerged || (c.y !== " " && c.y !== "?")),
    staged: list.some((c) => c.unmerged || (c.x !== " " && c.x !== "?")),
  };
}

// Git's order: parents before children, one line of history at a time. Merge commits are left out.
function pickOrder(store: Store, ids: string[]): string[] {
  const inSet = new Set(ids);
  const waiting = new Map<string, number>(ids.map((id) => [id, 1]));
  for (const id of ids) for (const p of commitAt(store, id).parents) if (inSet.has(p)) waiting.set(p, waiting.get(p)! + 1);
  const stack = ids.filter((id) => waiting.get(id) === 1).reverse();
  const out: string[] = [];
  while (stack.length) {
    const id = stack.pop()!;
    for (const p of commitAt(store, id).parents) {
      if (!inSet.has(p)) continue;
      waiting.set(p, waiting.get(p)! - 1);
      if (waiting.get(p) === 1) stack.push(p); // the last child is out, so the parent may follow
    }
    out.push(id);
  }
  return out.reverse().filter((id) => commitAt(store, id).parents.length <= 1);
}

const isEmptyCommit = (store: Store, id: string) => {
  const c = commitAt(store, id);
  return c.tree === (c.parents.length ? commitAt(store, c.parents[0]).tree : EMPTY_TREE);
};

// Picks one commit on top of HEAD. Returns false when it stopped on a conflict.
function pickOne(ctx: Ctx, op: RebaseOp, id: string, pairs: Pairs, action: string): boolean {
  const store = ctx.world.objects;
  const c = commitAt(store, id);
  const head = headId(ctx.repo);
  const parent = c.parents[0] ?? null;
  // A commit that already sits on HEAD is reused, not copied.
  if (parent === head) {
    if (moveFiles(ctx, head, id, "safe")) fail("sim.not-supported", 2, UNTRACKED);
    moveHead(ctx, id, `${action}: fast-forward`);
    return true;
  }
  const subject = firstLine(c.message);
  const r = mergeInto(ctx, parent, head, id, { ours: "HEAD", theirs: `${short(store, id)} (${subject})` });
  if ("blocked" in r) fail("sim.not-supported", 2, UNTRACKED);
  if (r.conflicts.length) {
    for (const l of r.said) ctx.out(l); // git keeps a pick's merge messages back unless it stops
    ctx.err(`error: could not apply ${short(store, id)}... ${subject}`);
    ctx.err(`Could not apply ${short(store, id)}... # ${subjectOf(c.message)}`);
    ctx.emit({ type: "conflict", repo: ctx.name, paths: r.conflicts });
    op.stopped = id;
    op.message = `${c.message}\n# Conflicts:\n${r.conflicts.map((p) => `#\t${p}\n`).join("")}`;
    return false;
  }
  const tree = indexTree(ctx);
  // No change left: git drops the commit, unless it was empty from the start.
  if (tree === commitAt(store, head).tree && !isEmptyCommit(store, id)) {
    ctx.err(`dropping ${id} ${subject} -- patch contents already upstream`);
    return true;
  }
  const made = makeCommit(ctx, { tree, parents: [head], message: c.message, author: c.author });
  moveHead(ctx, made, `${action} (pick): ${subject}`);
  pairs.push([id, made]);
  return true;
}

function copies(ctx: Ctx, pairs: Pairs): void {
  if (pairs.length) ctx.emit({ type: "copy", repo: ctx.name, pairs });
}

// Picks what is left on the list, then puts the branch on the result. The action starts each reflog line.
function run(ctx: Ctx, op: RebaseOp, pairs: Pairs, action = "rebase"): number | void {
  for (let id = op.todo.shift(); id !== undefined; id = op.todo.shift()) {
    op.done.push(id);
    if (!pickOne(ctx, op, id, pairs, action)) { copies(ctx, pairs); return ctx.stop("rebase.conflict", 1); }
  }
  const now = op.branch && ctx.repo.refs[op.branch];
  if (op.branch && now !== op.orig) { // the branch moved or went away midway, so git leaves the rebase open
    ctx.err(`error: update_ref failed for ref '${op.branch}': cannot lock ref '${op.branch}': ${now ? `is at ${now} but expected ${op.orig}` : `unable to resolve reference '${op.branch}'`}`);
    ctx.err(`error: could not update ${op.branch}`);
    copies(ctx, pairs);
    return ctx.stop("rebase.branch-moved", 1);
  }
  delete ctx.work.op;
  if (op.branch) {
    setRef(ctx, op.branch, headId(ctx.repo));
    setHead(ctx, op.branch, `${action} (finish): returning to ${op.branch}`);
  }
  ctx.err(`Successfully rebased and updated ${op.branch ?? "detached HEAD"}.`);
  copies(ctx, pairs);
}

function goOn(ctx: Ctx, op: RebaseOp): number | void {
  if (dirt(ctx).unstaged) {
    for (const p of unmergedPaths(ctx)) ctx.out(`${p}: needs merge`);
    ctx.out("You must edit all merge conflicts and then");
    ctx.out("mark them as resolved using git add");
    return ctx.stop("rebase.unresolved", 1);
  }
  const pairs: Pairs = [];
  const head = headId(ctx.repo);
  // What is staged becomes the stopped commit, with its message and author. Nothing staged drops it.
  if (op.stopped && stagedPaths(ctx, head).length) {
    const c = commitAt(ctx.world.objects, op.stopped);
    const made = makeCommit(ctx, { tree: indexTree(ctx), parents: [head], message: c.message, author: c.author });
    moveHead(ctx, made, `rebase (continue): ${firstLine(c.message)}`);
    commitSummary(ctx, made, "never");
    pairs.push([op.stopped, made]);
  }
  delete op.message;
  return run(ctx, op, pairs);
}

function skip(ctx: Ctx, op: RebaseOp): number | void {
  const head = headId(ctx.repo);
  const blocked = moveFiles(ctx, head, head, "reset");
  if (blocked) fail("rebase.skip-blocked", 128, ...blockedLines(blocked, "reset", "reset"), "fatal: could not discard worktree changes");
  delete op.message;
  return run(ctx, op, []);
}

function abort(ctx: Ctx, op: RebaseOp): void {
  const blocked = moveFiles(ctx, headId(ctx.repo), op.orig, "reset");
  if (blocked) fail("rebase.abort-blocked", 128, ...blockedLines(blocked, "reset", "reset"), `fatal: could not move back to ${op.orig}`);
  delete ctx.work.op;
  if (op.branch) {
    const msg = `rebase (abort): returning to ${op.branch}`;
    if (ctx.repo.head === op.branch) moveHead(ctx, op.orig, msg); // git logs the branch move in HEAD's reflog too
    else setRef(ctx, op.branch, op.orig);
    setHead(ctx, op.branch, msg);
  } else moveHead(ctx, op.orig, `rebase (abort): returning to ${op.orig}`); // a branch checked out midway moves too
}

function start(ctx: Ctx, words: string[], ontoWord: string | undefined): number | void {
  const op = ctx.work.op;
  if (isRebase(op)) fail("rebase.in-progress", 128, ...IN_PROGRESS);
  if (words.length > 1) fail("sim.not-supported", 2, `The simulator rebases the branch you are on. Switch first: git switch ${words[1]}, then git rebase ${words[0]}`);
  const branch = ctx.repo.head.startsWith("refs/heads/") ? ctx.repo.head : null;
  if (!words.length) notYetUpstream(ctx, "rebase");
  if (!words.length) return noUpstream(ctx, branch);
  const up = find(ctx, words[0]);
  if (!("id" in up)) fail("rebase.bad-upstream", 128, `fatal: invalid upstream '${words[0]}'`);
  const ontoName = ontoWord ?? words[0];
  const onto = find(ctx, ontoName);
  if (!("id" in onto)) fail("rebase.bad-onto", 128, `fatal: Does not point to a valid commit '${ontoName}'`);
  return rebaseOnto(ctx, up.id, onto.id, ontoName);
}

// Rebases the current branch: the commits that upstream lacks go on top of onto. For git rebase and git pull.
export function rebaseOnto(ctx: Ctx, upId: string, ontoId: string, ontoName: string, action = "rebase"): number | void {
  const store = ctx.world.objects, op = ctx.work.op;
  const branch = ctx.repo.head.startsWith("refs/heads/") ? ctx.repo.head : null;
  const up = { id: upId }, onto = { id: ontoId };
  for (const p of unmergedPaths(ctx)) ctx.out(`${p}: needs merge`);
  const d = dirt(ctx);
  if (d.unstaged || d.staged) {
    if (d.unstaged) ctx.err("error: cannot rebase: You have unstaged changes.");
    if (d.staged) ctx.err(d.unstaged ? "error: additionally, your index contains uncommitted changes." : "error: cannot rebase: Your index contains uncommitted changes.");
    ctx.err("error: Please commit or stash them.");
    return ctx.stop("rebase.dirty", 1);
  }
  // Git would start a rebase on top of a stopped merge or pick. The simulator keeps one at a time.
  if (op) fail("sim.not-supported", 2, `The simulator cannot start a rebase in the middle of a ${op.kind}. Finish it first, or run: git ${op.kind} --abort`);

  const head = headId(ctx.repo);
  const only = (list: string[]) => list.length === 1 && list[0] === onto.id;
  // Git takes the shortcut only when no merge commit sits on the way from HEAD back to onto.
  const linear = (): boolean => {
    for (let id = head; id !== onto.id; ) {
      const parents = commitAt(store, id).parents;
      if (parents.length !== 1) return parents.length === 0;
      id = parents[0];
    }
    return true;
  };
  if (only(mergeBases(store, onto.id, head)) && only(mergeBases(store, up.id, head)) && linear()) {
    ctx.out(branch ? `Current branch ${branch.slice(11)} is up to date.` : "HEAD is up to date.");
    return;
  }

  // A commit whose change upstream already has is left out. Merges and empty commits never count.
  const single = (id: string) => commitAt(store, id).parents.length <= 1;
  const mine = pickOrder(store, walk(store, [head], [up.id]));
  const theirs = mine.length ? new Set(walk(store, [up.id], [head]).filter(single).map((id) => patchKey(ctx, id))) : new Set<string>();
  const todo: string[] = [];
  for (const id of mine) {
    if (!isEmptyCommit(store, id) && theirs.has(patchKey(ctx, id))) ctx.err(`warning: skipped previously applied commit ${short(store, id)}`);
    else todo.push(id);
  }

  // A commit that already sits on the new base is kept as it is, so the files go straight to it.
  let to = onto.id;
  const done: string[] = [];
  while (todo.length && commitAt(store, todo[0]).parents[0] === to) { to = todo[0]; done.push(todo.shift()!); }
  const b = moveFiles(ctx, head, to, "safe");
  if (b) {
    for (const l of blockedLines(b, "checkout", "switch branches")) ctx.err(l);
    ctx.err("error: could not detach HEAD");
    return ctx.stop("rebase.blocked", 1);
  }
  setHead(ctx, to, `${action} (start): checkout ${ontoName}`);
  const rop: RebaseOp = { kind: "rebase", branch, orig: head, onto: onto.id, done, todo };
  ctx.work.op = rop;
  return run(ctx, rop, [], action);
}

export function rebase(ctx: Ctx, argv: string[]): number | void {
  const a = parseArgs(argv, { "--onto": "value", "--continue": "flag", "--skip": "flag", "--abort": "flag", "--quit": "flag", "-i": "flag", "--interactive": "flag" }, { "--interactive": "-i" });
  if (a.opts["-i"]) fail("sim.not-yet", 2, "The simulator does not have interactive rebase yet.");
  const cut = argv.indexOf("--");
  const modes = [...new Set((cut < 0 ? argv : argv.slice(0, cut)).filter((w) => MODES.includes(w)))];
  if (modes.length > 1) fail("rebase.bad-options", 129, `error: options '${modes[1]}' and '${modes[0]}' cannot be used together`);
  const words = [...a.args, ...(a.paths ?? [])];
  const onto = a.opts["--onto"];
  const before = ctx.work.op?.kind;
  const mode = modes[0];
  if (!mode) {
    const code = start(ctx, words, Array.isArray(onto) ? onto[onto.length - 1] : undefined);
    reportOp(ctx, before, "done");
    return code;
  }
  if (words.length || onto) fail("sim.not-supported", 2, `"git rebase ${mode}" takes nothing else. Type only: git rebase ${mode}`);
  const op = ctx.work.op;
  if (!isRebase(op)) fail("rebase.none", 128, "fatal: no rebase in progress");
  let code: number | void = undefined;
  if (mode === "--continue") code = goOn(ctx, op);
  else if (mode === "--skip") code = skip(ctx, op);
  else if (mode === "--abort") abort(ctx, op);
  else delete ctx.work.op; // --quit forgets the rebase and leaves HEAD and the files where they are
  reportOp(ctx, before, mode === "--abort" ? "abort" : mode === "--quit" ? "quit" : "done");
  return code;
}
