// What a drag means, always as one command line. Nothing here changes the world.
import { isAncestor, slugOf, urlOf, FORK, ORIGINAL, type RepoView } from "@gh-watch/git-sim/start";
import type { Now, Step } from "./lesson.ts";
import { named } from "./runner.ts";
import { finishLine, isStaged, waits } from "./state.ts";

type Place = RepoView["place"];
export const place = (n: Now, p: Place): RepoView | undefined => n.v.repos.find((r) => r.place === p);
export const short = (id: string): string => id.slice(0, 7);
const SLUG = { original: ORIGINAL, fork: FORK };

// What the laptop calls a place on GitHub, like origin.
export const remoteOf = (n: Now, p: "original" | "fork"): string | undefined => {
  const all = n.w.repos.laptop?.remotes ?? {};
  return Object.keys(all).find((name) => slugOf(all[name]) === SLUG[p]);
};
export const has = (n: Now, a: string, b: string): boolean => isAncestor(n.w.objects, a, b); // a is inside b

// The real branch behind a label like origin/main, and how far it went on since the last fetch.
export function realBranch(n: Now, label: string): { place: Place; name: string; say: string } | null {
  const cut = label.indexOf("/"), name = label.slice(cut + 1), url = n.w.repos.laptop?.remotes?.[label.slice(0, cut)];
  const p = url === undefined ? undefined : (["original", "fork"] as const).find((x) => slugOf(url) === SLUG[x]), r = p && place(n, p);
  const old = place(n, "laptop")?.labels.find((l) => l.kind === "remote" && l.name === label)?.id;
  if (!p || !r || !old) return null;
  const id = r.labels.find((l) => l.name === name)?.id, news = id ? r.commits.filter((c) => has(n, c.id, id) && !has(n, c.id, old)).length : 0;
  const [who, whose] = p === "fork" ? ["Your fork", "your fork"] : ["The original", "the original"];
  const say = !id ? `That branch is gone from ${whose}.`
    : id === old ? `${who} has nothing newer.`
      : has(n, id, old) ? `${who} went back to an older commit.`
        : !has(n, old, id) ? "The real branch has other commits now." // somebody replaced them
          : `${who} has ${news} newer commit${news === 1 ? "" : "s"}.`;
  return { place: p, name, say };
}

export const unsaved = (r: RepoView): boolean => r.files.some((f) => f.x !== "?" && f.x + f.y !== "  ");
export const hasMarks = (n: Now, path: string): boolean => /^(<{7} |>{7} )/m.test(n.w.repos.laptop?.work?.files[path] ?? "");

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
export function prLine(n: Now, name: string): string | null {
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
  if (kind === "file") return onto === "staged" && waits(f) && !hasMarks(n, path) ? `git add ${path}` : null;
  if (!isStaged(f)) return null;
  if (onto === "changed") return `git restore --staged ${path}`;
  if (onto !== "next") return null;
  if (r.op) return r.op.paths.length ? null : finishLine(r.op.kind);
  const asked = /^git commit .*-a?m (".+")$/.exec(step?.command ?? "")?.[1], all = r.files.filter((x) => isStaged(x)).length;
  const word = f.x === "A" ? "Add" : f.x === "D" ? "Remove" : "Update";
  const text = all > 1 ? `Update ${all} files` : `${word} ${path.slice(path.lastIndexOf("/") + 1)}`;
  return `git commit -m ${asked ?? `"${text}"`}`;
}

export function dropCommand(
  n: Now, step: Step | null,
  what: string, // repo:original, repo:fork, ref:fork:<name>, ref:laptop:<name>, commit:<id>, file:<path>, staged:<path>
  onto: string, // place:original, place:fork, place:laptop, staged, changed, next, dot:<id>, label:<name>
): string | null { // the names need no quotes, because the simulator refuses spaces and quotes in them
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
