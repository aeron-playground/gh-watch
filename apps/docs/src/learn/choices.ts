// What the menu of each thing offers. Every choice is one command line.
import type { RepoView } from "@gh-watch/git-sim/start";
import type { Now, Step } from "./lesson.ts";
import { dropCommand, has, hasMarks, place, prLine, remoteOf, short, unsaved } from "./moves.ts";
import { inConflict, isStaged, waits } from "./state.ts";

export interface Choice { say: string; command: string; fill?: true } // fill: only put it in the input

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

function fileMenu(n: Now, r: RepoView, kind: string, path: string, step: Step | null): (Choice | false)[] {
  const f = r.files.find((x) => x.path === path);
  if (!f || !(kind === "staged" ? isStaged(f) : waits(f))) return [];
  const kept = kind === "staged" ? dropCommand(n, step, `staged:${path}`, "next") : null; // null while another file is in conflict
  if (kind === "staged") return [
    kept !== null && (r.op || step?.drag?.onto === "next" ? { say: !r.op || r.op.kind === "merge" ? "Save it as a commit" : `Go on with the ${r.op.kind}`, command: kept } : { say: "Save it as a commit", command: MESSAGE, fill: true }),
    { say: "See what changed", command: `git diff --staged ${path}` },
    { say: "Take it out of Staged", command: `git restore --staged ${path}` },
  ];
  const torn = inConflict(f), known = f.x !== "?";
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
  else if (laptop && (kind === "file" || kind === "staged")) all = fileMenu(n, laptop, kind, rest, step);
  else if (laptop && kind === "ref") {
    const [, from, name] = /^(\w+):(.+)$/.exec(rest) ?? [], pr = dropCommand(n, step, what, "place:original"), remote = remoteOf(n, "fork");
    if (from === "laptop") all = labelMenu(n, laptop, name, dropCommand(n, step, what, "place:fork"));
    else if (from === "fork") all = [pr !== null && { say: "Open a pull request", command: pr }, remote !== undefined && { say: "Get the news", command: `git fetch ${remote}` }];
  }
  return all.filter((x): x is Choice => !!x);
}
