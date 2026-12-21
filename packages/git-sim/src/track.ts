import type { Ctx } from "./cli.ts";
import { labelId } from "./refs.ts";
import { ancestors } from "./revs.ts";
import type { Store } from "./objects.ts";
import type { Repo } from "./world.ts";

// "refs/remotes/origin/main" as git prints it: "origin/main".
export const shortLabel = (full: string): string => full.replace(/^refs\/(heads|remotes)\//, "");

// The remote label a branch follows, like refs/remotes/origin/main, or null when it follows nothing.
export function trackOf(repo: Repo, branch: string): { remote: string; label: string } | null {
  const t = repo.track && Object.hasOwn(repo.track, branch) ? repo.track[branch] : undefined;
  return t ? { remote: t.remote, label: `refs/remotes/${t.remote}/${t.merge.replace(/^refs\/heads\//, "")}` } : null;
}

// Commits only a has, and commits only b has.
export function aheadBehind(store: Store, a: string, b: string): { ahead: number; behind: number } {
  const A = ancestors(store, [a]), B = ancestors(store, [b]);
  let ahead = 0, behind = 0;
  for (const id of A) if (!B.has(id)) ahead++;
  for (const id of B) if (!A.has(id)) behind++;
  return { ahead, behind };
}

// The remote labels that end in this branch name, like origin/main and upstream/main for "main".
export function remoteLabelsFor(repo: Repo, name: string): string[] {
  return Object.keys(repo.remotes ?? {}).map((r) => `refs/remotes/${r}/${name}`).filter((full) => Object.hasOwn(repo.refs, full));
}

// The remote a label belongs to, when the label is a remote's own branch (not its HEAD).
export function remoteOfLabel(repo: Repo, full: string): { remote: string; branch: string } | null {
  if (!Object.hasOwn(repo.refs, full)) return null;
  for (const r of Object.keys(repo.remotes ?? {})) {
    const pre = `refs/remotes/${r}/`;
    if (full.startsWith(pre) && full !== pre + "HEAD") return { remote: r, branch: full.slice(pre.length) };
  }
  return null;
}

// Makes a branch follow a remote label and says so, as git does.
export function follow(ctx: Ctx, branch: string, full: string): void {
  const r = remoteOfLabel(ctx.repo, full)!;
  ctx.repo.track = { ...ctx.repo.track, [branch]: { remote: r.remote, merge: `refs/heads/${r.branch}` } };
  ctx.out(`branch '${branch}' set up to track '${shortLabel(full)}'.`);
}

const commits = (n: number) => `${n} commit${n === 1 ? "" : "s"}`;

// What status and switch say about the branch and the label it follows. Empty when it follows none.
export function trackingLines(ctx: Ctx, branch: string, advice: boolean): string[] {
  const t = trackOf(ctx.repo, branch);
  if (!t) return [];
  const name = shortLabel(t.label), there = labelId(ctx.repo, t.label);
  const here = ctx.repo.refs[`refs/heads/${branch}`];
  const tip = (line: string) => (advice ? [line] : []);
  if (!there) return [`Your branch is based on '${name}', but the upstream is gone.`, ...tip('  (use "git branch --unset-upstream" to fixup)')];
  const { ahead, behind } = aheadBehind(ctx.world.objects, here, there);
  if (!ahead && !behind) return [`Your branch is up to date with '${name}'.`];
  if (!behind) return [`Your branch is ahead of '${name}' by ${commits(ahead)}.`, ...tip('  (use "git push" to publish your local commits)')];
  if (!ahead) return [`Your branch is behind '${name}' by ${commits(behind)}, and can be fast-forwarded.`, ...tip('  (use "git pull" to update your local branch)')];
  return [`Your branch and '${name}' have diverged,`, `and have ${ahead} and ${behind} different commits each, respectively.`,
    ...tip('  (use "git pull" if you want to integrate the remote branch with yours)')];
}

// The short form in brackets, as status -sb and branch -vv print it: "ahead 1, behind 2", "gone", or "".
export function trackingCounts(ctx: Ctx, branch: string): string | null {
  const t = trackOf(ctx.repo, branch);
  if (!t) return null;
  const there = labelId(ctx.repo, t.label);
  if (!there) return "gone";
  const { ahead, behind } = aheadBehind(ctx.world.objects, ctx.repo.refs[`refs/heads/${branch}`], there);
  return [ahead ? `ahead ${ahead}` : "", behind ? `behind ${behind}` : ""].filter(Boolean).join(", ");
}
