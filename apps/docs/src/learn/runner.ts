// Walks a learner through a lesson: begins a step, runs inputs, sees the win, and finds a way back.
import { act, createWorld, exec, loaded, restore, snapshot, view, type Event, type Result, type World } from "@gh-watch/git-sim/start";
import type { Input, Lesson, Now, Ran, Step } from "./lesson.ts";

export interface Play {
  lesson: Lesson;
  world: World;
  step: number;
  ran: Ran[]; // since the step began
  start: string; // the world when the step began
  won: string | null; // the world when the step was won
  already: boolean; // the step's goal was true before the learner did anything
  news: Event[]; // what other people did just before the step
}

export const stepOf = (p: Play): Step => p.lesson.steps[p.step];

// The branch the learner works on: the one their pull request comes from, else the one they made.
function branchOf(w: World, v: Now["v"]): string {
  const mine = v.prs.filter((p) => p.head.startsWith("you:"));
  const pr = mine.find((p) => p.state === "open") ?? mine.find((p) => p.state === "merged") ?? mine.at(-1);
  if (pr) return pr.head.slice(4);
  const laptop = v.repos.find((r) => r.place === "laptop");
  if (laptop?.head.branch && laptop.head.branch !== "main") return laptop.head.branch;
  return laptop?.labels.find((l) => l.kind === "local" && l.name !== "main")?.name ?? "fix-typo";
}

const look = (w: World, ran: Ran[]): Now => {
  const v = view(w);
  return { w, v, ran, branch: branchOf(w, v) };
};
export const now = (p: Play): Now => look(p.world, p.ran);

export const named = (text: string, branch: string): string => text.replaceAll("{branch}", branch);

// What Show me does: fix the typo if it is still there, then run the command.
function inputsOf(s: Step, n: Now): Input[] {
  const out: Input[] = [];
  if (s.edit) {
    const { path, from, to } = s.edit, file = n.v.repos.find((r) => r.place === "laptop") && n.w.repos.laptop.work?.files[path];
    if (file?.includes(from)) out.push({ type: "edit", path, text: file.replace(from, to) });
  }
  if (s.fix) out.push(...s.fix(n));
  if (s.command) out.push(named(s.command, n.branch));
  return out;
}
export const ownInputs = (p: Play): Input[] => inputsOf(stepOf(p), now(p));

const run = (w: World, i: Input): Result => (typeof i === "string" ? exec(w, i) : act(w, i));
function unmet(s: Step, n: Now): string | null {
  const say = s.needs.find((need) => !need.ok(n))?.say;
  return (typeof say === "function" ? say(n) : say) ?? null;
}

// What stands in the step's way, in plain words, or null when all is well. The page fills in {branch}.
export const offPath = (p: Play): string | null => unmet(stepOf(p), now(p));

const done = (s: Step, n: Now): boolean => s.goal(n) && unmet(s, n) === null;
function judge(p: Play): void {
  if (p.won === null && done(stepOf(p), now(p))) p.won = snapshot(p.world);
}
const record = (i: Input, r: Result): Ran => ({ line: typeof i === "string" ? i : "", code: r.code, events: r.events });

// Rehearses the step's own way and takes it back. So after Restart, Show me always wins.
function winnable(w: World, s: Step): boolean {
  if (s.command && !loaded(named(s.command, "x"))) return true; // cannot be tried yet
  const here = snapshot(w), ran = inputsOf(s, look(w, [])).map((i) => record(i, run(w, i))), won = done(s, look(w, ran));
  restore(w, here);
  return won;
}

// Begins a step in the world as it is. False when the step cannot begin there.
function begin(p: Play, step: number): boolean {
  const s = p.lesson.steps[step], w = p.world, news: Event[] = [];
  for (const a of s.before?.(look(w, [])) ?? []) {
    const r = act(w, a);
    if (r.code !== 0) return false;
    news.push(...r.events);
  }
  if (!p.lesson.scene && (unmet(s, look(w, [])) !== null || !(done(s, look(w, [])) || winnable(w, s)))) return false;
  Object.assign(p, { step, ran: [], start: snapshot(w), won: null, already: false, news });
  judge(p);
  p.already = p.won !== null;
  return true;
}

// The world a lesson begins with. A setup may stop at a conflict, but it may not fail.
function begun(lesson: Lesson): World {
  const world = createWorld(lesson.scenario);
  lesson.setup?.forEach((input, i) => {
    const r = run(world, input);
    if (r.code !== 0 && !r.events.some((e) => e.type === "conflict")) throw new Error(`line ${i + 1} of the setup of ${lesson.id} failed`);
  });
  return world;
}

// Starts a lesson at any step, by doing every step before it the lesson's own way.
export function play(lesson: Lesson, step = 0): Play {
  const world = begun(lesson);
  for (const s of lesson.steps.slice(0, step)) {
    for (const a of s.before?.(look(world, [])) ?? []) act(world, a);
    for (const i of inputsOf(s, look(world, []))) run(world, i);
  }
  const p: Play = { lesson, world, step, ran: [], start: "", won: null, already: false, news: [] };
  if (!begin(p, step)) throw new Error(`step ${step + 1} of ${lesson.id} cannot begin`);
  return p;
}

export function put(p: Play, input: Input): Result {
  const r = run(p.world, input);
  if (p.lesson.scene) return r; // nothing to win, so nothing to remember
  p.ran.push(record(input, r));
  judge(p);
  return r;
}

export function restart(p: Play): void {
  restore(p.world, p.start);
  p.ran = [];
  p.won = null;
  judge(p);
}

// Whether playing the lesson up to this step needs commands that are not loaded yet.
export const needsMore = (lesson: Lesson, step: number): boolean =>
  [...(lesson.setup ?? []), ...lesson.steps.slice(0, step).map((s) => s.command)].some((l) => typeof l === "string" && !loaded(named(l, "x")));

// Goes to the next step, from the learner's world, or else the won one, or else a clean replay.
export function next(p: Play): "ok" | "put-back" | "replayed" | "wait" { // wait: the replay needs commands that are not loaded
  const to = p.step + 1, won = p.won;
  if (won === null || to >= p.lesson.steps.length) return "ok";
  const here = snapshot(p.world);
  if (begin(p, to)) return "ok";
  restore(p.world, won);
  if (won !== here && begin(p, to)) return "put-back";
  if (needsMore(p.lesson, to)) {
    restore(p.world, here);
    return "wait";
  }
  Object.assign(p, play(p.lesson, to));
  return "replayed";
}

export const chapterStart = (lesson: Lesson, chapter: number): number => lesson.steps.findIndex((s) => s.chapter === chapter);
