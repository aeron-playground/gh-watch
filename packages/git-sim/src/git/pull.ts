import { Fail, fail, parseArgs, type Handler } from "../cli.ts";
import type { ErrCode } from "../errors.ts";
import { slugOf } from "../places.ts";
import { headBranch, headId } from "../refs.ts";
import { isAncestor } from "../revs.ts";
import { unmergedPaths } from "../trees.ts";
import { fetchFrom } from "./fetch.ts";
import { mergeWith } from "./merge.ts";
import { dirt, rebaseOnto } from "./rebase.ts";

const BRANCH = "refs/heads/";
const SEE = ["Please specify which branch you want to merge with.", "See git-pull(1) for details.", "", "    git pull <remote> <branch>", ""];

// git pull [--rebase | --no-rebase | --ff-only] [<remote> [<branch>]]
export const pull: Handler = (ctx, argv) => { // a fetch, then a merge, a rebase or a fast-forward
  const a = parseArgs(argv, { "--rebase": "flag", "-r": "flag", "--no-rebase": "flag", "--ff-only": "flag" }, { "-r": "--rebase" });
  if (a.paths) fail("sim.not-supported", 2, "git pull takes no file names.");
  let mode: "ask" | "merge" | "rebase" | "ff-only" = "ask"; // the last of the three options wins
  for (const w of argv) mode = w === "--rebase" || w === "-r" ? "rebase" : w === "--no-rebase" ? "merge" : w === "--ff-only" ? "ff-only" : mode;
  const [word, name, ...more] = a.args;
  if (more.length) fail("sim.not-supported", 2, "The simulator pulls one branch at a time, like: git pull upstream main");
  if (word !== undefined && (word.includes("://") || slugOf(word))) fail("sim.not-supported", 2, "Pull from a remote by its name, like: git pull upstream main");

  // Checks git makes before it fetches anything.
  if (unmergedPaths(ctx).length) fail("pull.unmerged", 128, "error: Pulling is not possible because you have unmerged files.", "fatal: Exiting because of an unresolved conflict.");
  const op = ctx.work.op;
  if (op) fail("sim.not-supported", 2, `The simulator cannot pull in the middle of a ${op.kind}. Finish it first: git ${op.kind} --continue, or git ${op.kind} --abort.`);
  if (mode === "rebase") {
    const d = dirt(ctx);
    if (d.unstaged || d.staged) {
      fail("pull.dirty", 128, `error: cannot pull with rebase: ${d.unstaged ? "You have unstaged changes." : "Your index contains uncommitted changes."}`,
        ...(d.unstaged && d.staged ? ["error: additionally, your index contains uncommitted changes."] : []), "error: Please commit or stash them.");
    }
  }

  // The fetch. When it fails, git pull ends with exit 1 and fetch's words.
  const current = headBranch(ctx.repo);
  const follows = current !== null && ctx.repo.track && Object.hasOwn(ctx.repo.track, current) ? ctx.repo.track[current] : undefined;
  const remote = word ?? follows?.remote ?? "origin";
  if (word !== undefined || Object.hasOwn(ctx.repo.remotes ?? {}, remote)) {
    try { fetchFrom(ctx, remote, name); } catch (e) {
      if (e instanceof Fail && !e.code.startsWith("sim.")) fail("pull.fetch-failed", 1, ...e.lines);
      throw e;
    }
  }

  // What to bring in. These stops keep what the fetch brought, as git does.
  const stop = (code: ErrCode, exit: number, ...lines: string[]): number => { for (const l of lines) ctx.err(l); return ctx.stop(code, exit); };
  if (current === null && name === undefined) return stop("pull.detached", 1, "You are not currently on a branch.", ...SEE);
  if (word === undefined && !follows) {
    return stop("pull.no-tracking", 1, "There is no tracking information for the current branch.", ...SEE,
      "If you wish to set tracking information for this branch you can do so with:", "", `    git branch --set-upstream-to=<remote>/<branch> ${current}`, "");
  }
  if (name === undefined && (!follows || follows.remote !== remote)) {
    return stop("pull.no-branch", 1, `You asked to pull from the remote '${remote}', but did not specify`, "a branch. Because this is not the default configured remote",
      "for your current branch, you must specify a branch on the command line.");
  }
  const branch = name?.replace(/^refs\/heads\//, "") ?? follows!.merge.slice(BRANCH.length);
  const label = `refs/remotes/${remote}/${branch}`;
  const hosted = ctx.world.repos[slugOf(ctx.repo.remotes?.[remote] ?? "") ?? ""];
  const there = hosted ? Object.hasOwn(hosted.refs, BRANCH + branch) : Object.hasOwn(ctx.repo.refs, label); // git asks the remote, not the old label
  if (!there) {
    return stop("pull.gone", 1, `Your configuration specifies to merge with the ref '${BRANCH + branch}'`, "from the remote, but no such ref was fetched.");
  }

  // Bring it in. Up to date and fast-forward come first, whatever the way.
  const store = ctx.world.objects, head = headId(ctx.repo), theirs = ctx.repo.refs[label];
  const action = ["pull", ...argv].join(" "); // git's reflog lines start with the command as typed
  if (theirs === head || (mode !== "rebase" && isAncestor(store, theirs, head))) { ctx.out("Already up to date."); return; }
  const forward = isAncestor(store, head, theirs);
  if (!forward && mode === "ask") return stop("pull.diverged", 128, "fatal: Need to specify how to reconcile divergent branches.");
  if (!forward && mode === "ff-only") return stop("pull.not-ff", 128, "fatal: Not possible to fast-forward, aborting.");
  if (mode === "rebase" && !forward) return rebaseOnto(ctx, theirs, theirs, theirs, action);
  const url = ctx.repo.remotes![remote].replace(/\/$/, "").replace(/\.git$/, "");
  const into = current === "main" || current === "master" ? "" : ` into ${current ?? "HEAD"}`;
  return mergeWith(ctx, theirs, { label: theirs, message: `Merge branch '${branch}' of ${url}${into}\n`, reflog: action, ff: "yes", squash: false, given: false });
};
