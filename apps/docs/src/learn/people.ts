// The other people of the playground. Jonas works on the same project, and Mira looks after your pull request.
import { ORIGINAL, WORK_DIR, act, blobText, diffLines, filesAt, headId, laptopOf, mergeBases, slugOf, snapshot, splitLines, wouldConflict, type Action, type World } from "@gh-watch/git-sim/start";
import type { Now } from "./lesson.ts";

export type Deed = "push" | "same-line" | "comment" | "ask" | "merge" | "squash" | "rebase" | "close";
// name: what Undo calls it. say: what the terminal says about it. why: what to do first.
export type Answer = { action: Action; name: string; say: string; why?: undefined } | { action?: undefined; why: string };

const FIRST = "Change a line and commit it first. Then Jonas can change the same line.";
const TORN = "Your pull request has a conflict. Bring main into your branch, solve it, and push. Then Mira can merge it.";
const ALONE = "One of your commits does not fit on main by itself. Merge or Squash works here.";
const COMMENTS = ["Nice work! I will read it today.", "Thanks! Did you try it on your own laptop?", "This looks good to me so far."];
const ASKS = ["Can you add a line to the docs about this?", "Please make the commit message a bit clearer.", "One more thing: can you keep the lines short?"];
const MERGES = {
  merge: ["Mira's merge", "Your commits are on main now, with one extra commit that joins them."],
  squash: ["Mira's squash merge", "All its commits are one new commit on main now."],
  rebase: ["Mira's rebase merge", "Your commits are on main now, as new copies."],
};

const mainOf = (w: World): string => w.repos[ORIGINAL].refs["refs/heads/main"];
const jonas = (message: string, path: string, text: string): Action => ({ type: "push", by: "jonas", repo: ORIGINAL, branch: "main", message, files: { [path]: text } });

// The world after an action, or the simulator's reason against it. The real world stays as it is.
function after(w: World, a: Action): World | string {
  const copy: World = { ...JSON.parse(snapshot(w)), objects: { ...w.objects } }, r = act(copy, a);
  return r.code === 0 ? copy : r.lines[0].spans.map((s) => s.text).join("");
}

// The command that brings what Jonas pushed. Nothing when you have no remote for it, or stand outside the folder.
function getIt(w: World): string {
  const remote = w.cwd === WORK_DIR && Object.entries(laptopOf(w)?.remotes ?? {}).find(([, url]) => slugOf(url) === ORIGINAL)?.[0];
  return remote ? ` \`git fetch ${remote}\` gets it.` : "";
}

// Jonas's own words for a line.
function reword(line: string, prose: boolean): string {
  if (line.includes("Jonas")) return line.replace("Jonas", "Jonas again");
  return prose ? `${line.replace(/[.!?]$/, "")}, says Jonas.` : `${line} // Jonas`;
}

// A change by Jonas at a place that your commits changed too, so that git cannot join the two.
function sameLine(w: World): Answer {
  const laptop = laptopOf(w), head = laptop && headId(laptop), bases = head ? mergeBases(w.objects, head, mainOf(w)) : [];
  if (!head || bases.length !== 1) return { why: FIRST };
  const [old, yours, theirs] = [bases[0], head, mainOf(w)].map((id) => filesAt(w.objects, id));
  const linesOf = (files: Readonly<Record<string, string>>, path: string) => (Object.hasOwn(files, path) ? splitLines(blobText(w.objects, files[path])) : []);
  for (const path of new Set([...Object.keys(old), ...Object.keys(yours)])) {
    const before = linesOf(old, path), prose = /\.(md|txt)$/.test(path);
    for (const { a, an } of diffLines(before, linesOf(yours, path))) {
      const lines = linesOf(theirs, path), same = an ? lines.indexOf(before[a]) : -1;
      const at = same >= 0 ? same : a ? lines.indexOf(before[a - 1]) + 1 : 0; // the line itself, or the place after the line above it
      if (same >= 0 || lines[at]?.includes("Jonas")) lines[at] = reword(lines[at], prose);
      else lines.splice(at, 0, prose ? "Jonas added this line." : "// Jonas added this line");
      const action = jonas(`Change a line of ${path}`, path, lines.join("\n") + "\n"), next = after(w, action);
      if (typeof next !== "string" && wouldConflict(next, head, mainOf(next))) return { action, name: `Jonas's change of ${path}`, say: `Jonas changed ${path} at the same place as you.${getIt(w)} Merge it then, and you get a conflict to solve.` };
    }
  }
  return { why: FIRST };
}

// Jonas adds a file of his own, so he is never in your way.
function push(w: World): Answer {
  const taken = { ...filesAt(w.objects, mainOf(w)), ...laptopOf(w)?.work?.files };
  let k = 1;
  while (Object.hasOwn(taken, `docs/tip-${k}.md`)) k++;
  return { action: jonas(`Add tip ${k}`, `docs/tip-${k}.md`, `Tip ${k}, by Jonas.\n`), name: "Jonas's push", say: `Jonas pushed a commit to the original project.${getIt(w)}` };
}

function mira(w: World, what: Exclude<Deed, "push" | "same-line">): Answer {
  const { prs } = w.github, pr = prs.findLast((p) => p.state === "open"), by = w.maintainer;
  if (!pr) return { why: prs.length ? `Your pull request is ${prs.at(-1)!.state}. Open a new one first.` : "Open a pull request first." };
  const number = pr.number;
  if (what === "close") return { action: { type: "close-pr", pr: number, by }, name: "Mira's close of your pull request", say: "Mira closed your pull request." };
  if (what === "comment" || what === "ask") {
    const asks = what === "ask", state = asks ? "changes" : "comment", texts = asks ? ASKS : COMMENTS;
    const text = texts[pr.reviews.filter((r) => r.state === state).length % texts.length];
    return { action: { type: "review", pr: number, by, state, text }, name: asks ? "Mira's request for a change" : "Mira's comment", say: `Mira ${asks ? "asks for a change" : "wrote"}: ${text}` };
  }
  const [name, then] = MERGES[what];
  return { action: { type: "merge-pr", pr: number, by, how: what }, name, say: `Mira merged your pull request. ${then}` };
}

// What a button does now, or what has to come first.
export function deed(n: Now, what: Deed): Answer {
  const { w } = n;
  const answer = what === "push" ? push(w) : what === "same-line" ? sameLine(w) : mira(w, what);
  const next = answer.action && after(w, answer.action);
  if (typeof next !== "string") return answer;
  return { why: what === "rebase" && ready(n, what) ? ALONE : Object.hasOwn(MERGES, what) ? TORN : next }; // a merge fails only for a conflict
}

// Whether a button looks open. A rebase tries every commit, so before a press it looks like a merge.
export const ready = (n: Now, what: Deed): boolean => !!deed(n, what === "rebase" ? "merge" : what).action;
