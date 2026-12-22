import { byteOrder, commitAt, type Store } from "./objects.ts";
import { headBranch, headId } from "./refs.ts";
import { changes } from "./status.ts";
import { subjectOf } from "./text.ts";
import { prCommits, prMergeable } from "./github.ts";
import { aheadBehind, trackOf } from "./track.ts";
import { LAPTOP, NO_ID, type OpKind, type Review, type World } from "./world.ts";

export interface PrView { number: number; title: string; state: "open" | "merged" | "closed"; by: string; head: string; base: string; commits: string[]; mergeable: boolean; reviews: Review[] }

export interface Track { upstream: string; ahead: number; behind: number; gone?: true } // gone: the label it follows was deleted
export interface RepoView {
  name: string;
  place: "original" | "fork" | "laptop";
  title: string; // lumen-dev/lumen, you/lumen or Your laptop
  head: { branch?: string; id: string }; // no branch when detached
  labels: { name: string; id: string; kind: "local" | "remote"; track?: Track }[]; // short names, local ones first
  commits: { id: string; parents: string[]; subject: string; by: string; mine: boolean; time: number; live: boolean }[]; // parents first
  files: { path: string; x: string; y: string }[]; // every working and deleted file, with "  " when clean
  op?: { kind: OpKind; paths: string[] }; // paths still in conflict
  stash: number;
}

// Adds every commit the tips can reach to `seen`.
function reach(store: Store, tips: string[], seen: Set<string>): void {
  const stack = tips.filter((id) => id !== NO_ID);
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...commitAt(store, id).parents);
  }
}

// The listed commits with parents first, in the order they were made where that order allows.
function parentsFirst(store: Store, made: string[], listed: Set<string>): string[] {
  const out: string[] = [];
  const done = new Set<string>();
  const visit = (id: string): void => {
    if (done.has(id) || !listed.has(id)) return;
    done.add(id);
    for (const p of commitAt(store, id).parents) visit(p);
    out.push(id);
  };
  for (const id of made) visit(id);
  for (const id of listed) visit(id);
  return out;
}

function repoView(w: World, name: string): RepoView {
  const repo = w.repos[name], work = repo.work, store = w.objects;
  const head = headId(repo), branch = headBranch(repo);
  const refs = Object.keys(repo.refs).filter((r) => r.startsWith("refs/heads/") || r.startsWith("refs/remotes/")).sort(byteOrder);
  const live = new Set<string>();
  reach(store, [head, ...refs.map((r) => repo.refs[r])], live);
  // Commits only the reflog remembers, like the one an amend replaced. Stash commits are in neither.
  const listed = new Set(live);
  if (work) reach(store, work.reflog.flatMap((e) => [e.from, e.to]), listed);
  const me = w.user;
  const commits = parentsFirst(store, Object.keys(repo.commits), listed).map((id) => {
    const c = commitAt(store, id);
    const mine = c.author.name === me.name && c.author.email === me.email;
    return { id, parents: [...c.parents], subject: subjectOf(c.message), by: c.author.name, mine, time: c.author.time, live: live.has(id) };
  });
  const place = name === LAPTOP ? "laptop" : Object.hasOwn(w.github.parents, name) ? "fork" : "original";
  const follows = (b: string): Track | undefined => {
    const t = trackOf(repo, b);
    if (!t) return undefined;
    const upstream = t.label.slice(13);
    return Object.hasOwn(repo.refs, t.label) ? { upstream, ...aheadBehind(store, repo.refs[`refs/heads/${b}`], repo.refs[t.label]) } : { upstream, ahead: 0, behind: 0, gone: true };
  };
  const view: RepoView = {
    name, place, title: place === "laptop" ? "Your laptop" : name,
    head: branch ? { branch, id: head } : { id: head },
    labels: refs.map((r) => {
      if (!r.startsWith("refs/heads/")) return { name: r.slice(13), id: repo.refs[r], kind: "remote" as const };
      const track = follows(r.slice(11));
      return track ? { name: r.slice(11), id: repo.refs[r], kind: "local" as const, track } : { name: r.slice(11), id: repo.refs[r], kind: "local" as const };
    }),
    commits,
    files: [],
    stash: work ? work.stash.length : 0,
  };
  if (!work) return view;
  // changes() shows a new folder once as "web/", so untracked files are listed here one by one.
  const tracked = new Map(changes(w, name).filter((c) => c.x !== "?").map((c) => [c.path, c]));
  const paths = new Set([...Object.keys(work.files), ...Object.keys(work.index), ...tracked.keys()]);
  view.files = [...paths].sort(byteOrder).map((path) => {
    const c = tracked.get(path);
    if (c) return { path, x: c.x, y: c.y };
    return Object.hasOwn(work.index, path) ? { path, x: " ", y: " " } : { path, x: "?", y: "?" };
  });
  if (work.op) view.op = { kind: work.op.kind, paths: Object.keys(work.index).filter((p) => !work.index[p].id).sort(byteOrder) };
  return view;
}

const RANK = { original: 0, fork: 1, laptop: 2 };

// What the board draws: each repo's commits, labels, files and state, as plain data.
export interface View { repos: RepoView[]; prs: PrView[]; cwd: string }

export function view(w: World): View {
  const prs = w.github.prs.map((p) => ({ number: p.number, title: p.title, state: p.state, by: p.by, head: `${p.head.repo.split("/")[0]}:${p.head.branch}`, base: p.base.branch,
    commits: prCommits(w, p), mergeable: p.state === "open" && prMergeable(w, p), reviews: p.reviews.map((r) => ({ ...r })) }));
  const repos = Object.keys(w.repos).map((name) => repoView(w, name)).sort((a, b) => RANK[a.place] - RANK[b.place]);
  return { repos, prs, cwd: w.cwd };
}
