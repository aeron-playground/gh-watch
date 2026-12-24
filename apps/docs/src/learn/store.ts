// The lesson's memory: runs commands in order, keeps their output, undoes, and saves in the browser.
import { ENGINE_VERSION, HOME, loaded, restore, snapshot, view, type Action, type Line, type Result, type Span, type View, type World } from "@gh-watch/git-sim/start";
import type { complete, hintFor } from "@gh-watch/git-sim/help";
import type { Lesson } from "./lesson.ts";
import { chapterStart, needsMore, next, now, offPath, play, put, restart, type Play } from "./runner.ts";

export type Row = Line | { kind: "cmd"; prompt: string; spans: Span[] };
export interface Change {
  how: "run" | "back" | "jump" | "note"; // a command or an event, undo, another place in the lesson, only a new line
  result: Result | null;
  before: View;
  after: View;
  line: string;
}
export interface More { hintFor: typeof hintFor; complete: typeof complete } // the second download
export type Disk = Pick<Storage, "getItem" | "setItem">;
export interface Store {
  readonly play: Play;
  readonly rows: Row[];
  readonly history: string[];
  help(): More | null; // null until the second download is here
  load(): Promise<More>; // gets the second download, once
  run(line: string): Promise<Result>;
  act(a: Action, name?: string): Result; // name: what Undo says it took back
  undo(): boolean;
  canUndo(): boolean;
  restart(): void;
  next(): Promise<void>;
  goChapter(i: number): Promise<void>;
  startOver(): void;
  enter(p: Play, text: string, first?: boolean): void; // another start for the playground. first: a new visit, with nothing to go back to
  revived: boolean; // the play came back from an earlier visit
  saved(): boolean; // false when the browser does not keep the work
  say(text: string): void; // a note in the terminal. Words in backticks become a command to press
  on(f: (c: Change) => void): void;
}

const KEY = "gh-watch:learn";
const MAX_ROWS = 200, MAX_UNDO = 100, MAX_HISTORY = 100;
export const OFFLINE = "The rest of the simulator did not load. Check your internet connection. Then try again, or reload the page. Your progress is saved.";
const NOT_SAVED = "Your browser could not save your progress. Keep this page open, because a reload goes back to an earlier point.";
const note = (text: string): Line => ({ kind: "note", spans: [{ text }] });

export interface Saved {
  version: number; engine: number; step: number; world: string; objects: World["objects"];
  start: string; won: string | null; already: boolean; ran: Play["ran"]; rows: Row[]; history: string[]; scene?: string;
}

// Every command moves the simulator's clock, so a change is a change in anything else.
export const still = (snap: string): string => snap.replace(/"clock":\d+/, "");
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

// Every lesson's saved data. Anything that is not ours, or not readable, counts as nothing.
export function readAll(disk: Disk | null): Record<string, unknown> {
  try {
    const all: unknown = JSON.parse(disk?.getItem(KEY) ?? "null");
    return isObject(all) && all.v === 1 && isObject(all.lessons) ? all.lessons : {};
  } catch {
    return {};
  }
}
// False when storage is blocked or full. The lesson goes on without saving.
function writeAll(disk: Disk | null, lessons: Record<string, unknown>): boolean {
  try {
    disk?.setItem(KEY, JSON.stringify({ v: 1, lessons }));
    return true;
  } catch {
    return false;
  }
}

// Drops what is saved of one lesson.
export function forget(lesson: Lesson, disk: Disk | null): void {
  const { [lesson.id]: _, ...rest } = readAll(disk);
  writeAll(disk, rest);
}

const isRow = (r: unknown): boolean => isObject(r) && typeof r.kind === "string" && Array.isArray(r.spans) && r.spans.every((s) => isObject(s) && typeof s.text === "string");

// The saved play, or null when any part of it does not hold up.
function revive(lesson: Lesson, s: Saved): Play | null {
  try {
    if (![s.world, s.start, s.won ?? ""].every((x) => typeof x === "string") || !Array.isArray(s.ran) || !s.ran.every((r) => isObject(r) && typeof r.code === "number")) return null;
    if (!s.rows.every(isRow) || !s.history.every((h) => typeof h === "string")) return null;
    const p = play(lesson);
    p.world.objects = s.objects;
    for (const snap of [s.start, s.won ?? s.start, s.world]) { // each one must be a world the board can draw
      restore(p.world, snap);
      Object.assign(p, { step: s.step, ran: s.ran, start: s.start, won: s.won, already: s.already });
      lesson.steps[s.step].goal(now(p));
    }
    return p;
  } catch {
    return null;
  }
}

// The folder and branch in front of a command, like ~/lumen (main).
export function promptOf(w: World, v: View): string {
  const laptop = v.repos.find((r) => r.place === "laptop"), folder = w.cwd.replace(HOME, "~");
  return laptop && folder !== "~" ? `${folder} (${laptop.head.branch ?? laptop.head.id.slice(0, 7)})` : folder;
}

export async function createStore(lesson: Lesson, disk: Disk | null, more: () => Promise<More>): Promise<Store> {
  let help: More | null = null, coming: Promise<More> | null = null;
  const load = (): Promise<More> => (coming ??= more().then((m) => (help = m), (e) => {
    coming = null; // so the next try asks again
    throw e;
  }));

  const own = disk, old = readAll(disk)[lesson.id] as Saved | undefined;
  const oldStep = isObject(old) && Number.isInteger(old.step) && lesson.steps[old.step] ? old.step : -1;
  const same = oldStep >= 0 && old!.version === lesson.version && old!.engine === ENGINE_VERSION;
  let p = same ? revive(lesson, old!) : null;
  let rows: Row[] = p ? old!.rows : [], history: string[] = p ? old!.history : [];
  if (!same && oldStep > 0) { // made by an older version: do the same steps again
    try {
      if (needsMore(lesson, oldStep)) await load();
      p = play(lesson, oldStep);
      rows = [note(`This lesson got an update, so your steps were played again up to step ${oldStep + 1}.`)];
    } catch {
      disk = null; // keep the old progress for the next visit
      rows = [note(`The rest of the simulator did not load, so you start at step 1 for now. Reload the page to go back to step ${oldStep + 1}.`)];
    }
  }
  const state: Play = p ?? play(lesson);

  let seen: View = view(state.world); // the world as the page last saw it
  let undos: Pick<Play, "ran" | "won" | "already">[] = [], worlds: string[] = [], names: string[] = [];
  interface Back { was: Play; undos: typeof undos; worlds: string[]; names: string[]; back: Back | null }
  let back: Back | null = null; // from before a jump to a chapter or a scene
  let warned = false, kept = true; // kept: the last save worked. One warning is enough
  let era = 0; // goes up when the world is replaced, so a command that waited is dropped
  let last: Promise<unknown> = Promise.resolve(), waiting = 0;
  const listeners: ((c: Change) => void)[] = [];

  function add(...lines: Row[]): void {
    rows.push(...lines);
    if (rows.length > MAX_ROWS) rows.splice(0, rows.length - MAX_ROWS);
  }
  function save(): void {
    const { step, world, start, won, already, ran } = state;
    const mine: Saved = { version: lesson.version, engine: ENGINE_VERSION, step, world: snapshot(world), objects: world.objects, start, won, already, ran, rows, history, scene: state.lesson.scene };
    kept = writeAll(disk, { ...readAll(disk), [lesson.id]: mine });
    if (kept || warned) return;
    warned = true;
    add(note(NOT_SAVED));
  }
  function tell(how: Change["how"], result: Result | null = null, line = ""): void {
    const before = seen;
    seen = view(state.world);
    save();
    for (const f of listeners) f({ how, result, before, after: seen, line });
  }
  function fresh(): void {
    era++;
    undos = [];
    worlds = [];
    names = [];
    back = null;
  }
  // Runs one input, and remembers the way back when it changed something.
  function change(input: string | Action, name: string): Result {
    const { ran, won, already } = state, world = snapshot(state.world), before = [...ran];
    const r = put(state, input);
    if (still(world) !== still(snapshot(state.world)) || won !== state.won) {
      undos.push({ ran: before, won, already });
      worlds.push(world);
      names.push(name);
      for (const list of [undos, worlds, names]) if (list.length > MAX_UNDO) list.shift();
    }
    return r;
  }

  async function runOne(line: string, born: number): Promise<Result> {
    if (era !== born) return { lines: [], events: [], code: 1 };
    add({ kind: "cmd", prompt: promptOf(state.world, seen), spans: [{ text: line }] });
    if (line && line !== history.at(-1)) history.push(line);
    if (history.length > MAX_HISTORY) history.shift();
    if (!loaded(line)) {
      const wait = note("One moment, the rest of the simulator is still loading.");
      try {
        if (!help) {
          add(wait);
          tell("note");
          await load();
          rows = rows.filter((r) => r !== wait);
        }
      } catch {
        rows = rows.filter((r) => r !== wait);
        const r: Result = { lines: [note(OFFLINE)], events: [], code: 1 };
        add(...r.lines);
        tell("note", r, line);
        return r;
      }
      if (era !== born) return { lines: [], events: [], code: 1 };
    }
    const r = change(line, line);
    if (r.events.some((e) => e.type === "clear")) rows.length = 0;
    add(...r.lines.map((l) => (r.code === 0 && l.kind === "err" ? { ...l, kind: "out" as const } : l))); // red is only for failures
    const hint = help?.hintFor(state.world, line, r);
    if (hint && (r.code || !offPath(state))) add(hint); // after a success the card may say that this was the wrong way
    tell("run", r, line);
    if (r.code !== 0 && !help) void hintLater(line, r);
    return r;
  }
  // The way out of an error, as soon as it is here. When something else happened since, it stays away.
  async function hintLater(line: string, r: Result): Promise<void> {
    const at = rows.at(-1), h = await load().catch(() => null), hint = rows.at(-1) === at ? h?.hintFor(state.world, line, r) : null;
    if (!hint) return;
    add(hint);
    tell("note");
  }

  // Puts another play in place of this one. was: what Undo brings back.
  function land(p: Play, was: Back | null, text: string): void {
    Object.assign(state, p);
    fresh();
    back = was;
    add(note(text));
    tell("jump");
  }
  // Takes back a jump to a chapter or a scene, with everything the learner had before it.
  function unjump(): boolean {
    if (!back) return false;
    era++;
    Object.assign(state, back.was);
    ({ undos, worlds, names, back } = back);
    add(note(state.lesson.scene ? "Undo: took back the new start." : `Undo: took back the jump. You are at step ${state.step + 1} again.`));
    tell("jump");
    return true;
  }

  return {
    play: state,
    get rows() { return rows; },
    get history() { return history; },
    help: () => help,
    load,
    run(text) {
      const line = text.trim(), born = era;
      const job = waiting ? last.then(() => runOne(line, born)) : runOne(line, born);
      waiting++;
      last = job.finally(() => { waiting--; });
      return job;
    },
    act(a, name = a.type === "edit" ? `your edit of ${a.path}` : "") {
      const r = change(a, name);
      add(...r.lines);
      tell("run", r);
      return r;
    },
    canUndo: () => worlds.length > 0 || back !== null,
    undo() {
      const world = worlds.pop(), name = names.pop(), rest = undos.pop();
      if (world === undefined) return unjump();
      restore(state.world, world);
      Object.assign(state, rest);
      add(note(`Undo: took back ${name}`));
      tell("back");
      return true;
    },
    restart() {
      restart(state);
      fresh();
      add(note("This step starts again, with everything as it was."));
      tell("jump");
    },
    async next() {
      const from = state.step, born = era;
      let how = next(state);
      if (how === "wait") {
        try {
          await load();
        } catch {
          add(note(OFFLINE));
          return tell("note");
        }
        if (era !== born || state.step !== from) return;
        how = next(state);
      }
      if (state.step === from) return;
      fresh();
      if (how === "put-back") add(note("The next step needs your project as it was when you finished the last one, so it was put back."));
      if (how === "replayed") add(note("The next step could not start from your project, so the lesson was played again up to here."));
      if (how === "ok") tell("run", { lines: [], events: state.news, code: 0 });
      else tell("jump");
    },
    async goChapter(i) {
      const step = chapterStart(lesson, i), born = era;
      if (needsMore(lesson, step)) {
        try {
          await load();
        } catch {
          add(note(OFFLINE));
          return tell("note");
        }
        if (era !== born) return;
      }
      const from = back && !worlds.length ? back : { was: { ...state }, undos, worlds, names, back: null }; // only looked around: keep the first
      land(play(lesson, step), from, `Chapter ${i + 1}: ${lesson.chapters[i]}. The steps before it are done for you. Undo takes you back.`);
    },
    startOver() {
      disk = own; // the old progress is given up now
      Object.assign(state, play(lesson));
      fresh();
      rows = [];
      history = [];
      tell("jump");
    },
    enter(p, text, first) {
      land(p, first ? null : { was: { ...state }, undos, worlds, names, back }, first ? text : `${text} Undo takes you back.`);
    },
    revived: p !== null,
    saved: () => kept,
    say(text) {
      add({ kind: "note", spans: text.split("`").map((text, i) => (i % 2 ? { text, tone: "cmd" } : { text })) });
      tell("note");
    },
    on(f) { listeners.push(f); },
  };
}
