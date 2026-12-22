// What a drag or a menu choice means, always as one command line. Nothing here changes the world.
// Names need no quotes: the simulator has no file or branch with a space or a quote in its name.
import { isAncestor, slugOf, urlOf, FORK, ORIGINAL, type RepoView } from "@gh-watch/git-sim/start";
import type { Now, Step } from "./lesson.ts";
import { named } from "./runner.ts";

// what: repo:original, repo:fork, ref:fork:<name>, ref:laptop:<name>, commit:<id>, file:<path>, staged:<path>
// onto: place:original, place:fork, place:laptop, staged, changed, next, dot:<id>, label:<name>
export interface Choice { say: string; command: string; fill?: true } // fill: only put it in the input

type Place = RepoView["place"];
type FileState = RepoView["files"][number];
export const inConflict = (r: RepoView, f: FileState): boolean => r.op?.paths.includes(f.path) ?? false;
export const waits = (r: RepoView, f: FileState): boolean => f.y !== " " || inConflict(r, f); // a change that is not staged
export const isStaged = (r: RepoView, f: FileState): boolean => f.x !== " " && f.x !== "?" && !inConflict(r, f);
export const finishLine = (kind: string): string => (kind === "merge" ? "git commit --no-edit" : `git ${kind} --continue`);

const place = (n: Now, p: Place): RepoView | undefined => n.v.repos.find((r) => r.place === p);
const short = (id: string): string => id.slice(0, 7);
const SLUG = { original: ORIGINAL, fork: FORK };

// What the laptop calls a place on GitHub, like origin.
const remoteOf = (n: Now, p: "original" | "fork"): string | undefined => {
  const all = n.w.repos.laptop?.remotes ?? {};
  return Object.keys(all).find((name) => slugOf(all[name]) === SLUG[p]);
};
const has = (n: Now, a: string, b: string): boolean => isAncestor(n.w.objects, a, b); // a is inside b
const unsaved = (r: RepoView): boolean => r.files.some((f) => f.x !== "?" && f.x + f.y !== "  ");
const hasMarks = (n: Now, path: string): boolean => /^(<{7} |>{7} )/m.test(n.w.repos.laptop?.work?.files[path] ?? "");

// The commit under a drop, and the best name for it.
function target(r: RepoView, onto: string, not?: string): { id: string; name: string; label?: RepoView["labels"][number] } | null {
  const [, kind, rest] = /^(dot|label):(.+)$/.exec(onto) ?? [];
  if (kind === "label") {
    const label = r.labels.find((l) => l.name === rest);
    return label ? { id: label.id, name: rest, label } : null;
  }
  if (kind !== "dot") return null;
  return { id: rest, name: r.labels.find((l) => l.id === rest && l.name !== not)?.name ?? short(rest) };
}

function pushLine(n: Now, r: RepoView, name: string): string | null {
  const remote = remoteOf(n, "fork"), mine = r.labels.find((l) => l.kind === "local" && l.name === name);
  if (!remote || !mine || !place(n, "fork")) return null;
  const there = r.labels.find((l) => l.kind === "remote" && l.name === `${remote}/${name}`)?.id;
  const apart = there !== undefined && !has(n, there, mine.id) && !has(n, mine.id, there);
  const force = apart && name !== "main" ? " --force-with-lease" : ""; // never teach a force push to main
  const follows = mine.track && !mine.track.gone ? mine.track.upstream : undefined;
  if (r.head.branch !== name) return `git push${force} ${remote} ${name}`;
  return follows === `${remote}/${name}` ? `git push${force}` : `git push${force}${follows ? "" : " -u"} ${remote} ${name}`;
}

// gh opens a pull request from the branch you are on.
function prLine(n: Now, name: string): string | null {
  const open = n.v.prs.some((p) => p.state === "open" && p.head === `you:${name}`);
  return !open && name !== "main" && place(n, "laptop")?.head.branch === name && place(n, "fork")?.labels.some((l) => l.name === name) ? "gh pr create --fill" : null;
}

function placeLine(n: Now, from: Place, onto: string): string | null {
  const laptop = place(n, "laptop");
  if (from === "laptop") return null;
  if (onto === "place:fork") return from === "original" && !place(n, "fork") ? `gh repo fork ${ORIGINAL}` : null;
  if (onto !== "place:laptop") return null;
  if (!laptop) return from === "fork" ? `git clone ${urlOf(FORK)}` : null;
  const remote = remoteOf(n, from), taken = Object.keys(n.w.repos.laptop?.remotes ?? {}), name = from === "fork" ? "origin" : "upstream";
  return remote ? `git fetch ${remote}` : taken.includes(name) ? `git remote set-url ${name} ${urlOf(SLUG[from])}` : `git remote add ${name} ${urlOf(SLUG[from])}`;
}

function moveLine(n: Now, r: RepoView, name: string, onto: string): string | null {
  const to = target(r, onto, name), { id: cur, branch } = r.head, moved = r.labels.find((l) => l.name === name);
  if (!to || !moved) return null;
  if (name === branch) {
    if (to.id === cur) return null;
    if (has(n, to.id, cur)) return `git reset ${unsaved(r) ? "" : "--hard "}${to.name}`; // keeps changes that are not saved
    return has(n, cur, to.id) ? `git merge ${to.name}` : `git rebase ${to.name}`;
  }
  const other = to.label?.kind === "local" && to.label.name !== branch; // a label of a branch you are not on
  return to.id === cur && !other && !has(n, moved.id, cur) ? `git merge ${name}` : null;
}

function pickLine(n: Now, r: RepoView, id: string, onto: string): string | null {
  const to = target(r, onto), one = (r.commits.find((c) => c.id === id)?.parents.length ?? 2) < 2;
  return to?.id === r.head.id && one && !has(n, id, r.head.id) ? `git cherry-pick ${short(id)}` : null;
}

function fileLine(n: Now, r: RepoView, kind: string, path: string, onto: string, step: Step | null): string | null {
  const f = r.files.find((x) => x.path === path);
  if (!f) return null;
  if (kind === "file") return onto === "staged" && waits(r, f) && !hasMarks(n, path) ? `git add ${path}` : null;
  if (!isStaged(r, f)) return null;
  if (onto === "changed") return `git restore --staged ${path}`;
  if (onto !== "next") return null;
  if (r.op) return r.op.paths.length ? null : finishLine(r.op.kind);
  const asked = /^git commit .*-a?m (".+")$/.exec(step?.command ?? "")?.[1], all = r.files.filter((x) => isStaged(r, x)).length;
  const word = f.x === "A" ? "Add" : f.x === "D" ? "Remove" : "Update";
  const text = all > 1 ? `Update ${all} files` : `${word} ${path.slice(path.lastIndexOf("/") + 1)}`;
  return `git commit -m ${asked ?? `"${text}"`}`;
}

export function dropCommand(n: Now, step: Step | null, what: string, onto: string): string | null {
  const laptop = place(n, "laptop"), spot = (t: string) => (laptop && target(laptop, t)?.id) ?? t;
  if (step?.drag && step.command && named(step.drag.what, n.branch) === what && spot(named(step.drag.onto, n.branch)) === spot(onto)) return named(step.command, n.branch);
  const [, kind, rest] = /^(\w+):(.+)$/s.exec(what) ?? [];
  if (kind === "repo") return placeLine(n, rest as Place, onto);
  if (!laptop) return null;
  if (kind === "commit") return pickLine(n, laptop, rest, onto);
  if (kind === "file" || kind === "staged") return fileLine(n, laptop, kind, rest, onto, step);
  const [, from, name] = /^(\w+):(.+)$/.exec(rest ?? "") ?? [];
  if (from === "fork") return onto === "place:original" ? prLine(n, name) : null;
  if (from !== "laptop") return null;
  return onto === "place:fork" ? pushLine(n, laptop, name) : moveLine(n, laptop, name, onto);
}

const MESSAGE = 'git commit -m ""'; // the cursor goes between the quotes

function labelMenu(n: Now, r: RepoView, name: string, push: string | null): (Choice | false | null)[] {
  const label = r.labels.find((l) => l.name === name), { branch, id: cur } = r.head;
  if (!label) return [];
  const here = branch ?? "this commit", local = label.kind === "local", pr = prLine(n, name);
  if (name === branch) return [
    push !== null && { say: "Send it to your fork", command: push },
    pr !== null && { say: "Open a pull request", command: pr },
    { say: "Read its history", command: "git log --oneline" },
    { say: "See where you are", command: "git status" },
  ];
  const cut = name.indexOf("/"), own = name.slice(cut + 1), behind = has(n, label.id, cur);
  return [
    local && { say: "Go to this branch", command: `git switch ${name}` },
    !local && !r.labels.some((l) => l.name === own) && { say: "Work on this branch", command: `git switch ${own}` },
    !behind && { say: `Bring it into ${here}`, command: `git merge ${name}` },
    !behind && branch !== undefined && !has(n, cur, label.id) && { say: `Move ${here} on top of it`, command: `git rebase ${name}` },
    !local && { say: "Get the news", command: `git fetch ${name.slice(0, cut)}` },
    local && push !== null && { say: "Send it to your fork", command: push },
    local && name !== "main" && { say: "Delete this label", command: `git branch -d ${name}` },
  ];
}

function commitMenu(n: Now, r: RepoView, id: string): (Choice | false)[] {
  const c = r.commits.find((x) => x.id === id), { branch, id: cur } = r.head, here = branch ?? "this commit";
  if (!c) return [];
  const mine = has(n, id, cur), one = c.parents.length === 1;
  return [
    { say: "See what it changed", command: `git show ${short(id)}` },
    !mine && one && { say: `Copy it onto ${here}`, command: `git cherry-pick ${short(id)}` },
    mine && one && { say: "Undo it with a new commit", command: `git revert --no-edit ${short(id)}` },
    mine && id !== cur && branch !== undefined && { say: `Move ${here} back to here`, command: `git reset ${unsaved(r) ? "" : "--hard "}${short(id)}` },
    { say: "Start a new branch here", command: `git switch -c my-idea ${short(id)}`, fill: true },
    id !== cur && { say: "Go here without a branch", command: `git switch --detach ${short(id)}` },
  ];
}

function fileMenu(n: Now, r: RepoView, kind: string, path: string): (Choice | false)[] {
  const f = r.files.find((x) => x.path === path);
  if (!f || !(kind === "staged" ? isStaged(r, f) : waits(r, f))) return [];
  if (kind === "staged") return [
    { say: "Save it as a commit", command: MESSAGE, fill: true },
    { say: "See what changed", command: `git diff --staged ${path}` },
    { say: "Take it out of Staged", command: `git restore --staged ${path}` },
  ];
  const torn = inConflict(r, f), known = f.x !== "?";
  return [
    !hasMarks(n, path) && { say: "Put it in Staged", command: `git add ${path}` },
    known && { say: "See what changed", command: `git diff ${path}` },
    known && !torn && { say: "Throw the change away", command: `git restore ${path}` },
  ];
}

export function menuFor(n: Now, what: string, step: Step | null = null): Choice[] {
  const laptop = place(n, "laptop"), [, kind, rest] = /^(\w+):(.+)$/s.exec(what) ?? [];
  let all: (Choice | false | null)[] = [];
  if (kind === "repo") {
    const SAY: [string, string][] = [["gh repo fork", "Make your own copy"], ["git clone", "Bring it to your laptop"], ["git fetch", "Get the news"], ["git remote", "Give it a name on your laptop"]];
    all = ["place:fork", "place:laptop"].map((onto) => dropCommand(n, step, what, onto)).map((command) => command !== null && { say: SAY.find(([start]) => command.startsWith(start))![1], command });
  } else if (laptop && kind === "commit") all = commitMenu(n, laptop, rest);
  else if (laptop && (kind === "file" || kind === "staged")) all = fileMenu(n, laptop, kind, rest);
  else if (laptop && kind === "ref") {
    const [, from, name] = /^(\w+):(.+)$/.exec(rest) ?? [], pr = dropCommand(n, step, what, "place:original"), remote = remoteOf(n, "fork");
    if (from === "laptop") all = labelMenu(n, laptop, name, dropCommand(n, step, what, "place:fork"));
    else if (from === "fork") all = [pr !== null && { say: "Open a pull request", command: pr }, remote !== undefined && { say: "Get the news", command: `git fetch ${remote}` }];
  }
  return all.filter((x): x is Choice => !!x);
}
