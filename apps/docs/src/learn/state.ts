// What state a file is in, and how to finish what git is in the middle of.
import type { RepoView } from "@gh-watch/git-sim/start";

type FileState = RepoView["files"][number];
export const inConflict = (r: RepoView, f: FileState): boolean => r.op?.paths.includes(f.path) ?? false;
export const waits = (r: RepoView, f: FileState): boolean => f.y !== " " || inConflict(r, f); // a change that is not staged
export const isStaged = (r: RepoView, f: FileState): boolean => f.x !== " " && f.x !== "?" && !inConflict(r, f);
export const finishLine = (kind: string): string => (kind === "merge" ? "git commit --no-edit" : `git ${kind} --continue`);
