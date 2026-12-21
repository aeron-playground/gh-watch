import { putBlob, putCommit, putTree, type Person, type Store } from "./objects.ts";
import { cleanText, pathProblem } from "./files.ts";

export type { Person };
export const ENGINE_VERSION = 2;
export const T0 = 1797552000; // 2026-12-18 00:00:00 UTC
export const NO_ID = "0".repeat(40);
export const HOME = "/home/you"; // the shell's home folder
// Where the learner's project folder is said to be, when git prints a path.
export const WORK_DIR = "/home/you/lumen";
export const LAPTOP = "laptop"; // the laptop's key in world.repos
export const ORIGINAL = "lumen-dev/lumen"; // the project on the pretend GitHub
export const LOGIN = "you"; // the learner's GitHub account
export const FORK = "you/lumen"; // the learner's fork, once made

export interface SeedCommit { by: Person; message: string; files: Record<string, string | null> }
// laptop: milestone 1's world. github: only on GitHub. cloned: your fork cloned, upstream fetched.
export type Start = "laptop" | "github" | "cloned";
export interface Scenario { user: Person; seed: SeedCommit[]; start?: Start; people?: Record<string, Person>; maintainer?: string }
// No id means the path is in conflict, and base, ours and theirs hold the three versions.
export interface IndexEntry { id?: string; base?: string; ours?: string; theirs?: string }
export interface LogEntry { from: string; to: string; text: string }
export type OpKind = "merge" | "rebase" | "cherry-pick" | "revert";
export interface Op { kind: OpKind; [key: string]: unknown }
export interface Work {
  files: Record<string, string>;
  index: Record<string, IndexEntry>;
  reflog: LogEntry[];
  stash: string[];
  dirs: string[]; // empty folders made in the shell, which git never sees
  op?: Op;
}
export interface Track { remote: string; merge: string } // like branch.<name>.remote and branch.<name>.merge
// head is "refs/heads/<name>" on a branch and a commit id when detached.
export interface Repo {
  commits: Record<string, 1>; refs: Record<string, string>; head: string; work?: Work;
  sym?: Record<string, string>; // symbolic labels besides HEAD, like refs/remotes/origin/HEAD -> refs/remotes/origin/main
  remotes?: Record<string, string>; // remote name -> address as typed, in the order added
  track?: Record<string, Track>; // branch short name -> what it follows
}
export interface Review { by: string; state: "comment" | "changes" | "approve"; text: string; time: number }
export interface PullRequest {
  number: number; title: string; body: string; by: string; // by is a login
  base: { repo: string; branch: string }; head: { repo: string; branch: string };
  state: "open" | "merged" | "closed"; reviews: Review[];
  merged?: { id: string; how: "merge" | "squash" | "rebase"; by: string };
  commits?: string[]; // kept at the merge, oldest first
}
export interface GitHub { parents: Record<string, string>; prs: PullRequest[] } // fork slug -> parent slug
export interface World {
  version: number; clock: number; user: Person; me: string; objects: Store; repos: Record<string, Repo>;
  cwd: string; github: GitHub; people: Record<string, Person>; maintainer: string; // people: login -> who
}

export function createWorld(s: Scenario): World {
  if (!s.seed.length) throw new Error("a scenario needs at least one commit");
  const objects: Store = {};
  const files: Record<string, string> = {};
  const commits: Record<string, 1> = {};
  const reflog: LogEntry[] = [];
  let tip = NO_ID;
  s.seed.forEach((c, i) => {
    for (const path of Object.keys(c.files)) {
      const problem = pathProblem(path, files, {});
      if (problem) throw new Error(`bad seed path ${path}: ${problem.note}`);
      const text = c.files[path];
      if (text === null) delete files[path];
      else files[path] = cleanText(text);
    }
    const blobs: Record<string, string> = {};
    for (const path of Object.keys(files)) blobs[path] = putBlob(objects, files[path]);
    const who = { name: c.by.name, email: c.by.email, time: T0 + 60 * i };
    const id = putCommit(objects, { tree: putTree(objects, blobs), parents: i ? [tip] : [], author: who, committer: who, message: c.message + "\n" });
    reflog.unshift({ from: tip, to: id, text: `${i ? "commit" : "commit (initial)"}: ${c.message.split("\n")[0]}` });
    commits[id] = 1;
    tip = id;
  });
  const index: Record<string, IndexEntry> = {};
  for (const path of Object.keys(files)) index[path] = { id: putBlob(objects, files[path]) };
  const start = s.start ?? "laptop";
  const main = { "refs/heads/main": tip };
  const hosted = (): Repo => ({ commits: { ...commits }, refs: { ...main }, head: "refs/heads/main" });
  const repos: Record<string, Repo> = {};
  const github: GitHub = { parents: {}, prs: [] };
  if (start !== "laptop") repos[ORIGINAL] = hosted();
  if (start === "cloned") { repos[FORK] = hosted(); github.parents[FORK] = ORIGINAL; }
  const work: Work = { files, index, reflog, stash: [], dirs: [] };
  if (start === "laptop") repos[LAPTOP] = { commits, refs: main, head: "refs/heads/main", work };
  if (start === "cloned") {
    work.reflog = [{ from: NO_ID, to: tip, text: `clone: from ${urlOf(FORK)}` }];
    repos[LAPTOP] = {
      commits, head: "refs/heads/main", work,
      refs: { ...main, "refs/remotes/origin/main": tip, "refs/remotes/upstream/main": tip },
      sym: { "refs/remotes/origin/HEAD": "refs/remotes/origin/main", "refs/remotes/upstream/HEAD": "refs/remotes/upstream/main" },
      remotes: { origin: urlOf(FORK), upstream: urlOf(ORIGINAL) },
      track: { main: { remote: "origin", merge: "refs/heads/main" } },
    };
  }
  return {
    version: ENGINE_VERSION, clock: T0 + 60 * (s.seed.length - 1), user: { name: s.user.name, email: s.user.email }, me: LAPTOP, objects, repos,
    cwd: start === "github" ? HOME : WORK_DIR, github, people: { ...s.people }, maintainer: s.maintainer ?? "",
  };
}

// The address git prints for a hosted repo.
export const urlOf = (slug: string): string => `https://github.com/${slug}.git`;

// Everything except the object store, which only ever grows.
export function snapshot(w: World): string {
  const { version, clock, user, me, repos, cwd, github, people, maintainer } = w;
  return JSON.stringify({ version, clock, user, me, repos, cwd, github, people, maintainer });
}

export function restore(w: World, snap: string): void {
  Object.assign(w, JSON.parse(snap));
}
