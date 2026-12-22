// What state a file is in, and how to finish what git is in the middle of.
import type { RepoView } from "@gh-watch/git-sim/start";

type FileState = RepoView["files"][number];
export const inConflict = (f: FileState): boolean => /U|AA|DD/.test(f.x + f.y); // git's own letters, so a stash pop counts too
export const waits = (f: FileState): boolean => f.y !== " " || inConflict(f); // a change that is not staged
export const isStaged = (f: FileState): boolean => f.x !== " " && f.x !== "?" && !inConflict(f);
export const finishLine = (kind: string): string => (kind === "merge" ? "git commit --no-edit" : `git ${kind} --continue`);
