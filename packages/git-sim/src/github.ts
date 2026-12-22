import { fail, type Env } from "./cli.ts";
import { merge3 } from "./merge3.ts";
import { copyCommits } from "./copy.ts";
import { blobText, byteOrder, commitAt, filesAt, putBlob, putCommit, putTree, type Commit, type Store } from "./objects.ts";
import { isAncestor, mergeBases, walk } from "./revs.ts";
import { splitLines } from "./difflines.ts";
import type { PullRequest, Review, World } from "./world.ts";

export interface ReviewAction { type: "review"; pr: number; by: string; state: Review["state"]; text: string }

// The commit a PR side's branch points at, or undefined when the branch is gone.
export function tipOf(w: World, side: { repo: string; branch: string }): string | undefined {
  const repo = Object.hasOwn(w.repos, side.repo) ? w.repos[side.repo] : undefined;
  const full = `refs/heads/${side.branch}`;
  return repo && Object.hasOwn(repo.refs, full) ? repo.refs[full] : undefined;
}

// The open PR whose head is this branch of this repo.
export function prFor(w: World, repo: string, branch: string): PullRequest | undefined {
  return w.github.prs.find((p) => p.state === "open" && p.head.repo === repo && p.head.branch === branch);
}

// The PR's commits: on its branch and not on the base, oldest first.
export function prCommits(w: World, pr: PullRequest): string[] {
  if (pr.commits) return pr.commits;
  const head = tipOf(w, pr.head), base = tipOf(w, pr.base);
  return head ? walk(w.objects, [head], base ? [base] : []).reverse() : [];
}

// A three-way merge of whole commits, with no working files: what GitHub does on its side.
export function mergeTrees(store: Store, base: string | null, ours: string, theirs: string): { files: Record<string, string>; conflicts: string[] } {
  const B = base ? filesAt(store, base) : {}, O = filesAt(store, ours), T = filesAt(store, theirs);
  const own = (f: Readonly<Record<string, string>>, p: string) => (Object.hasOwn(f, p) ? f[p] : undefined);
  const lines = (id: string | undefined) => (id ? splitLines(blobText(store, id)) : []);
  const files: Record<string, string> = {}, conflicts: string[] = [];
  for (const p of [...new Set([...Object.keys(B), ...Object.keys(O), ...Object.keys(T)])].sort(byteOrder)) {
    const b = own(B, p), o = own(O, p), t = own(T, p);
    let r: string | undefined;
    if (o === t || b === t) r = o;
    else if (b === o) r = t;
    else if (o && t) {
      const m = merge3(lines(b), lines(o), lines(t), "ours", "theirs");
      if (m.conflicts) conflicts.push(p);
      r = putBlob(store, m.lines.map((l) => l + "\n").join(""));
    } else { conflicts.push(p); r = o ?? t; } // changed on one side, deleted on the other
    if (r) files[p] = r;
  }
  for (const p of Object.keys(files)) {
    for (let cut = p.indexOf("/"); cut >= 0; cut = p.indexOf("/", cut + 1)) if (Object.hasOwn(files, p.slice(0, cut))) conflicts.push(p.slice(0, cut));
  }
  return { files, conflicts };
}

// Whether joining two commits stops at a conflict. Histories with no single common commit count as one.
export function wouldConflict(w: World, a: string, b: string): boolean {
  if (isAncestor(w.objects, a, b) || isAncestor(w.objects, b, a)) return false;
  const bases = mergeBases(w.objects, a, b);
  return bases.length !== 1 || mergeTrees(w.objects, bases[0], a, b).conflicts.length > 0;
}
// True when GitHub could merge the PR with no conflict.
export function prMergeable(w: World, pr: PullRequest): boolean {
  const head = tipOf(w, pr.head), base = tipOf(w, pr.base);
  return !!head && !!base && !wouldConflict(w, base, head);
}

// After a push moves or deletes a branch on GitHub: its open PR is updated, or closed if it is gone.
export function headMoved(env: Env, repo: string, branch: string, gone: boolean): void {
  const pr = prFor(env.world, repo, branch);
  if (!pr) return;
  if (gone) pr.state = "closed";
  env.emit({ type: "pr", number: pr.number, change: gone ? "closed" : "updated" });
}

// A review from someone on the team, at the world's clock.
export function reviewPr(env: Env, a: ReviewAction): void {
  const w = env.world;
  const bad = (why: string): never => fail("sim.bad-action", 2, why);
  const pr = w.github.prs.find((p) => p.number === a.pr);
  if (!pr) bad(`There is no pull request #${a.pr}.`);
  if (pr!.state !== "open") bad(`Pull request #${a.pr} is ${pr!.state}, so it takes no reviews.`);
  if (typeof a.by !== "string" || !Object.hasOwn(w.people, a.by)) bad(`There is no one called ${a.by} in this world.`);
  if (!["comment", "changes", "approve"].includes(a.state)) bad("A review is comment, changes or approve.");
  if (typeof a.text !== "string") bad("A review's text must be a string.");
  pr!.reviews.push({ by: a.by, state: a.state, text: a.text, time: w.clock });
  env.emit({ type: "pr", number: pr!.number, change: "review" });
}

export interface MergeAction { type: "merge-pr"; pr: number; by: string; how: "merge" | "squash" | "rebase" }
export interface CloseAction { type: "close-pr"; pr: number; by: string }

function mustBeOpen(pr: PullRequest): void {
  if (pr.state === "merged") fail("gh.pr-not-open", 1, `Pull request #${pr.number} was already merged.`);
  if (pr.state === "closed") fail("gh.pr-not-open", 1, `Pull request #${pr.number} is already closed.`);
}

// GitHub's merge button, pressed by someone on the team. Returns the base branch's new tip.
export function mergePr(env: Env, pr: PullRequest, by: string, how: MergeAction["how"]): string {
  const w = env.world, store = w.objects;
  mustBeOpen(pr);
  if (!prMergeable(w, pr)) fail("gh.not-mergeable", 1, `Pull request #${pr.number} is not mergeable: the merge commit cannot be cleanly created.`);
  const base = tipOf(w, pr.base)!, head = tipOf(w, pr.head)!, ids = prCommits(w, pr);
  const hosted = w.repos[pr.base.repo];
  if (how === "merge" && pr.head.repo !== pr.base.repo) { // only a true merge brings the PR's own commits into the base
    const sent = copyCommits(w, pr.head.repo, pr.base.repo, [head]);
    if (sent.length) env.emit({ type: "transfer", from: pr.head.repo, to: pr.base.repo, ids: sent });
  }
  const maint = { name: w.people[by].name, email: w.people[by].email, time: w.clock };
  const make = (tree: string, parents: string[], author: Commit["author"], message: string) => {
    const id = putCommit(store, { tree, parents, author, committer: maint, message });
    hosted.commits[id] = 1;
    return id;
  };
  const joined = () => putTree(store, mergeTrees(store, mergeBases(store, base, head)[0], base, head).files);
  let id = base;
  if (how === "merge") id = make(joined(), [base, head], maint, `Merge pull request #${pr.number} from ${pr.head.repo.split("/")[0]}/${pr.head.branch}\n\n${pr.title}\n`);
  if (how === "squash") id = make(joined(), [base], { ...w.user, time: w.clock }, `${pr.title} (#${pr.number})\n${pr.body ? `\n${pr.body}\n` : ""}`);
  for (const one of how === "rebase" ? ids : []) { // each commit goes on top, with its author kept and the maintainer as committer
    const c = commitAt(store, one);
    const r = mergeTrees(store, c.parents[0] ?? null, id, one);
    if (r.conflicts.length) fail("gh.not-mergeable", 1, `Pull request #${pr.number} cannot be rebased: a commit does not apply cleanly.`);
    id = make(putTree(store, r.files), [id], c.author, c.message);
  }
  hosted.refs[`refs/heads/${pr.base.branch}`] = id;
  pr.commits = ids; // GitHub keeps showing the PR's own commits after the merge
  pr.state = "merged";
  pr.merged = { id, how, by };
  env.emit({ type: "pr", number: pr.number, change: "merged" });
  return id;
}

export function closePr(env: Env, pr: PullRequest): void {
  mustBeOpen(pr);
  pr.state = "closed";
  env.emit({ type: "pr", number: pr.number, change: "closed" });
}

// The merge-pr and close-pr actions: someone on the team acts on a PR.
export function prAction(env: Env, a: MergeAction | CloseAction): void {
  const w = env.world;
  const bad = (why: string): never => fail("sim.bad-action", 2, why);
  const pr = w.github.prs.find((p) => p.number === a.pr) ?? bad(`There is no pull request #${a.pr}.`);
  if (typeof a.by !== "string" || !Object.hasOwn(w.people, a.by)) bad(`There is no one called ${a.by} in this world.`);
  if (a.type === "close-pr") return closePr(env, pr);
  if (!["merge", "squash", "rebase"].includes(a.how)) bad("A merge is merge, squash or rebase.");
  mergePr(env, pr, a.by, a.how);
}
