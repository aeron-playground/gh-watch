import { fail, parseArgs, type Ctx } from "../cli.ts";
import { blobText, filesAt } from "../objects.ts";
import { headBranch, headId, indexTree, logHead, makeCommit, moveHead, short, statPicture } from "../refs.ts";
import { shortLabel, trackOf } from "../track.ts";
import { find, isAncestor, mergeBases } from "../revs.ts";
import { cleanMessage } from "../text.ts";
import { isPick } from "../ops.ts";
import { blockedLines, mergeInto, moveFiles, stagedPaths, undoStaged, unmergedPaths } from "../trees.ts";
import { commit } from "./commit.ts";

// How git names what you merged, for the message: "branch 'fix'" or "commit 'abc1234'".
function mergedName(ctx: Ctx, word: string): string {
  const refs = ctx.repo.refs;
  const full = [word, `refs/${word}`, `refs/heads/${word}`, `refs/remotes/${word}`].find((r) => r.startsWith("refs/") && Object.hasOwn(refs, r));
  if (full && full.startsWith("refs/heads/")) return `branch '${word}'`;
  if (full && full.startsWith("refs/remotes/")) return `remote-tracking branch '${word}'`;
  // "fix~2" and "fix^" are an older commit of branch fix. Git calls that the early part.
  const carets = /\^+$/.exec(word);
  const tilde = /~(\d*)$/.exec(word);
  const stem = carets ? word.slice(0, carets.index) : tilde ? word.slice(0, tilde.index) : null;
  if (stem !== null && Object.hasOwn(refs, `refs/heads/${stem}`)) {
    const early = carets !== null || tilde![1] === "" || /[1-9]/.test(tilde![1]);
    return `branch '${stem}'${early ? " (early part)" : ""}`;
  }
  return `commit '${word}'`;
}

// The message git writes for a merge commit.
function mergeMessage(ctx: Ctx, word: string): string {
  const branch = headBranch(ctx.repo);
  const into = branch === "main" || branch === "master" ? "" : ` into ${branch ?? "HEAD"}`;
  return `Merge ${mergedName(ctx, word)}${into}\n`;
}

// Git uses the label the branch follows here. The simulator learns that with git pull.
function notYetUpstream(ctx: Ctx, cmd: string): void {
  const branch = headBranch(ctx.repo), t = branch ? trackOf(ctx.repo, branch) : null;
  if (t) fail("sim.not-yet", 2, `The simulator does not have "git ${cmd}" with no branch yet. Name it: git ${cmd} ${shortLabel(t.label)}`);
}

export function merge(ctx: Ctx, argv: string[]): number | void {
  const a = parseArgs(argv, {
    "--ff": "flag", "--no-ff": "flag", "--ff-only": "flag", "--squash": "flag", "--abort": "flag", "--continue": "flag", "--quit": "flag",
    "--no-edit": "flag", "-m": "value", "--message": "value",
  }, { "--message": "-m" });
  const words = [...a.args, ...(a.paths ?? [])];
  const store = ctx.world.objects;
  const head = headId(ctx.repo);
  const op = ctx.work.op;
  const merging = op !== undefined && op.kind === "merge";

  for (const flag of ["--abort", "--continue", "--quit"]) {
    if (a.opts[flag] && (words.length || Object.keys(a.opts).length > 1)) fail("sim.not-supported", 2, `"git merge ${flag}" takes nothing else. Type only: git merge ${flag}`);
  }
  if (a.opts["--abort"]) {
    if (!merging) fail("merge.no-merge", 128, "fatal: There is no merge to abort (MERGE_HEAD missing).");
    ctx.emit({ type: "op", repo: ctx.name, kind: "merge", state: "abort" });
    const problem = undoStaged(ctx, head);
    if (problem) fail("merge.undo-blocked", 128, problem, "fatal: Could not reset index file to revision 'HEAD'.");
    delete ctx.work.op;
    moveHead(ctx, head, "reset: moving to HEAD");
    return;
  }
  if (a.opts["--continue"]) {
    if (!merging) fail("merge.no-merge", 128, "fatal: There is no merge in progress (MERGE_HEAD missing).");
    return commit(ctx, []);
  }
  if (a.opts["--quit"]) {
    if (!merging) return;
    delete ctx.work.op;
    ctx.emit({ type: "op", repo: ctx.name, kind: "merge", state: "quit" });
    return;
  }

  if (unmergedPaths(ctx).length) fail("merge.unmerged", 128, "error: Merging is not possible because you have unmerged files.", "fatal: Exiting because of an unresolved conflict.");
  if (merging) fail("merge.in-progress", 128, "fatal: You have not concluded your merge (MERGE_HEAD exists).", "Please, commit your changes before you merge.");
  if (isPick(op) && op.stopped && op.stopped.kind === "cherry-pick") {
    fail("merge.in-pick", 128, "fatal: You have not concluded your cherry-pick (CHERRY_PICK_HEAD exists).", "Please, commit your changes before you merge.");
  }
  if (op) fail("sim.not-supported", 2, `The simulator cannot merge in the middle of a ${op.kind}. Finish it first: git ${op.kind} --continue, or git ${op.kind} --abort.`);
  // When several of --ff, --no-ff and --ff-only are given, the last one wins.
  let ff: "yes" | "no" | "only" = "yes";
  for (const word of argv) {
    if (word === "--") break;
    if (word === "--ff") ff = "yes"; else if (word === "--no-ff") ff = "no"; else if (word === "--ff-only") ff = "only";
  }
  const squash = a.opts["--squash"] === true;
  if (squash && ff === "no") fail("merge.bad-options", 128, "fatal: options '--squash' and '--no-ff.' cannot be used together");
  if (!words.length) notYetUpstream(ctx, "merge");
  if (!words.length) fail("merge.no-remote", 128, headBranch(ctx.repo) ? "fatal: No remote for the current branch." : "fatal: No current branch.");
  if (words.length > 1) fail("sim.not-supported", 2, "The simulator merges one branch at a time: git merge <branch>");
  const word = words[0];
  const found = find(ctx, word);
  if (!("id" in found)) fail("merge.bad-name", 1, `merge: ${word} - not something we can merge`);
  const given = Array.isArray(a.opts["-m"]) ? cleanMessage(a.opts["-m"].join("\n\n")) : null;
  if (given === "") fail("sim.not-supported", 2, "Give a message that is not empty, or leave -m out.");
  return mergeWith(ctx, found.id, { label: word, message: given ?? mergeMessage(ctx, word), reflog: `merge ${word}`, ff, squash, given: given !== null });
}

// How a merge names things: the conflict label for theirs, the commit message, and the reflog's first words.
export interface MergeHow { label: string; message: string; reflog: string; ff: "yes" | "no" | "only"; squash: boolean; given: boolean }

// Merges a commit into HEAD, for git merge and git pull.
export function mergeWith(ctx: Ctx, theirs: string, how: MergeHow): number | void {
  const store = ctx.world.objects, head = headId(ctx.repo);
  const { ff, squash, given } = how;
  if (isAncestor(store, theirs, head)) { ctx.out(squash ? "Already up to date. (nothing to squash)" : "Already up to date."); return; }

  // Fast-forward: our commit is in their past, so the branch only has to move ahead.
  if (ff !== "no" && isAncestor(store, head, theirs)) {
    ctx.out(`Updating ${short(store, head)}..${short(store, theirs)}`);
    const blocked = moveFiles(ctx, head, theirs, "safe");
    if (blocked) {
      for (const l of blockedLines(blocked, "merge", "merge")) ctx.err(l);
      return ctx.stop("merge.blocked", 1);
    }
    ctx.out(given ? "Fast-forward (no commit created; -m option ignored)" : "Fast-forward");
    if (squash) ctx.out("Squash commit -- not updating HEAD");
    else {
      moveHead(ctx, theirs, `${how.reflog}: Fast-forward`);
      ctx.emit({ type: "merge", repo: ctx.name, id: theirs, fast: true });
    }
    for (const l of statPicture(ctx, filesAt(store, head), filesAt(store, theirs))) ctx.out(l);
    return;
  }

  const bases = mergeBases(store, head, theirs);
  if (!bases.length) fail("merge.unrelated", 128, "fatal: refusing to merge unrelated histories");
  if (ff === "only") fail("merge.not-ff", 128, "fatal: Not possible to fast-forward, aborting.");
  if (bases.length > 1) {
    fail("sim.not-supported", 2, "The simulator cannot do this merge. These two branches were already merged into each other, once in each direction, so they have two starting points in common.");
  }
  // A real merge wants nothing staged.
  const staged = stagedPaths(ctx, head);
  if (staged.length) {
    ctx.err("error: Your local changes to the following files would be overwritten by merge:");
    ctx.err("  " + staged.join(" "));
    ctx.err("Merge with strategy ort failed.");
    // Real git puts the staged changes away and back here, and that leaves this line in the reflog.
    logHead(ctx, !ctx.repo.head.startsWith("refs/"), head, head, `${how.reflog}: updating HEAD`);
    const before = filesAt(store, head);
    for (const [p, e] of Object.entries(ctx.work.index)) {
      if (!Object.hasOwn(before, p) && !Object.hasOwn(ctx.work.files, p)) ctx.work.files[p] = blobText(store, e.id!); // the way back restores it
    }
    return ctx.stop("merge.failed", 2);
  }
  const message = how.message;
  const r = mergeInto(ctx, bases[0] ?? null, head, theirs, { ours: "HEAD", theirs: how.label });
  if ("blocked" in r) {
    for (const l of blockedLines(r.blocked, "merge", "merge")) ctx.err(l);
    ctx.err("Merge with strategy ort failed.");
    return ctx.stop("merge.failed", 2);
  }
  for (const l of r.said) ctx.out(l);
  if (squash) ctx.out("Squash commit -- not updating HEAD");
  if (r.conflicts.length) {
    ctx.out("Automatic merge failed; fix conflicts and then commit the result.");
    ctx.emit({ type: "conflict", repo: ctx.name, paths: r.conflicts });
    if (!squash) {
      // The message waits here until "git commit" finishes the merge.
      ctx.work.op = { kind: "merge", theirs, message: `${message}\n# Conflicts:\n${r.conflicts.map((p) => `#\t${p}\n`).join("")}` };
      ctx.emit({ type: "op", repo: ctx.name, kind: "merge", state: "start" });
    }
    return ctx.stop("merge.conflict", 1);
  }
  if (squash) { ctx.err("Automatic merge went well; stopped before committing as requested"); return; }
  const id = makeCommit(ctx, { tree: indexTree(ctx), parents: [head, theirs], message });
  moveHead(ctx, id, `${how.reflog}: Merge made by the 'ort' strategy.`);
  ctx.emit({ type: "merge", repo: ctx.name, id: theirs, fast: false });
  ctx.out("Merge made by the 'ort' strategy.");
  for (const l of statPicture(ctx, filesAt(store, head), filesAt(store, id))) ctx.out(l);
}
