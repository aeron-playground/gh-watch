import { putBlob, putCommit, putTree, type Person, type Store } from "./objects.ts";
import { cleanText, pathProblem } from "./files.ts";

export type { Person };
export const ENGINE_VERSION = 1;
export const T0 = 1797552000; // 2026-12-18 00:00:00 UTC
export const NO_ID = "0".repeat(40);
// Where the learner's project folder is said to be, when git prints a path.
export const WORK_DIR = "/home/you/lumen";

export interface SeedCommit { by: Person; message: string; files: Record<string, string | null> }
export interface Scenario { user: Person; seed: SeedCommit[] }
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
  op?: Op;
}
// head is "refs/heads/<name>" on a branch and a commit id when detached.
export interface Repo { commits: Record<string, 1>; refs: Record<string, string>; head: string; work?: Work }
export interface World { version: number; clock: number; user: Person; me: string; objects: Store; repos: Record<string, Repo> }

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
  const laptop: Repo = { commits, refs: { "refs/heads/main": tip }, head: "refs/heads/main", work: { files, index, reflog, stash: [] } };
  return { version: ENGINE_VERSION, clock: T0 + 60 * (s.seed.length - 1), user: { name: s.user.name, email: s.user.email }, me: "laptop", objects, repos: { laptop } };
}

// Everything except the object store, which only ever grows.
export function snapshot(w: World): string {
  return JSON.stringify({ version: w.version, clock: w.clock, user: w.user, me: w.me, repos: w.repos });
}

export function restore(w: World, snap: string): void {
  Object.assign(w, JSON.parse(snap));
}
