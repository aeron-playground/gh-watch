// Small questions about the world, which the lessons' goals and needs are made of.
import { ORIGINAL, FORK, WORK_DIR, blobText, commitAt, filesAt, isAncestor, slugOf, type PrView, type RepoView } from "@gh-watch/git-sim/start";
import type { Now } from "../lesson.ts";

const place = (n: Now, p: RepoView["place"]): RepoView | undefined => n.v.repos.find((r) => r.place === p);
export const original = (n: Now): RepoView => place(n, "original")!;
export const fork = (n: Now): RepoView | undefined => place(n, "fork");
export const laptop = (n: Now): RepoView | undefined => place(n, "laptop");

// The commit a label points at: a branch, or a remote label like upstream/main.
export const at = (r: RepoView | undefined, name: string): string | undefined => r?.labels.find((l) => l.name === name)?.id;
export const head = (n: Now): string => laptop(n)!.head.id;
export const inside = (n: Now): boolean => n.v.cwd === WORK_DIR;
// Whether everything in commit a is also in b. False when either is missing.
export const within = (n: Now, a: string | undefined, b: string | undefined): boolean => !!a && !!b && isAncestor(n.w.objects, a, b);

const address = (n: Now, remote: string): string | null => slugOf(n.w.repos.laptop?.remotes?.[remote] ?? "");
export const originIsFork = (n: Now): boolean => address(n, "origin") === FORK;
export const upstreamIs = (n: Now): "right" | "wrong" | "missing" =>
  n.w.repos.laptop?.remotes?.upstream === undefined ? "missing" : address(n, "upstream") === ORIGINAL ? "right" : "wrong";

// The learner's pull request: the open one, else the merged one, else the last one.
export const myPr = (n: Now): PrView | undefined => {
  const mine = n.v.prs.filter((p) => p.head === `you:${n.branch}`);
  return mine.find((p) => p.state === "open") ?? mine.find((p) => p.state === "merged") ?? mine.at(-1);
};

// The commits on the current branch that the original project does not have.
export function own(n: Now): string[] {
  const base = at(original(n), "main"), out: string[] = [], seen = new Set<string>(), stack = [head(n)];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id) || within(n, id, base)) continue;
    seen.add(id);
    out.push(id);
    stack.push(...commitAt(n.w.objects, id).parents);
  }
  return out;
}
export const joined = (n: Now): boolean => own(n).some((id) => commitAt(n.w.objects, id).parents.length > 1);

export const working = (n: Now, path: string): string | undefined => n.w.repos.laptop?.work?.files[path];
export const committed = (n: Now, path: string): string | undefined => {
  const id = filesAt(n.w.objects, head(n))[path];
  return id && blobText(n.w.objects, id);
};
export const stateOf = (n: Now, path: string): string => {
  const f = laptop(n)?.files.find((x) => x.path === path);
  return f ? f.x + f.y : "";
};
// Whether the folder and every commit of the learner hold only the original project's versions of a file.
export function untouched(n: Now, path: string): boolean {
  const theirs = new Set(original(n).commits.map((c) => filesAt(n.w.objects, c.id)[path]));
  const kept = (id: string) => { const blob = filesAt(n.w.objects, id)[path]; return !!blob && theirs.has(blob); };
  return stateOf(n, path) === "  " && [head(n), ...own(n)].every(kept);
}
// Whether git would delete this branch without a complaint: what it follows, or else the project, has its commits.
export function safeToDelete(n: Now, name: string): boolean {
  const mine = laptop(n)?.labels.find((l) => l.kind === "local" && l.name === name);
  return !mine || within(n, mine.id, (mine.track && at(laptop(n), mine.track.upstream)) ?? at(original(n), "main"));
}
// Whether every change to a file git knows is in a commit.
export const tidy = (n: Now): boolean => (laptop(n)?.files ?? []).every((f) => f.x === "?" || f.x + f.y === "  ");
// Whether a command that starts like this ran and worked since the step began.
export const didRun = (n: Now, start: RegExp): boolean => n.ran.some((r) => r.code === 0 && r.line.split(/&&|;/).some((part) => start.test(part.trim())));
export const wasRefused = (n: Now): boolean => n.ran.some((r) => r.events.some((e) => e.type === "rejected"));
