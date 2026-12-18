import { filesAt } from "./objects.ts";
import { restore, snapshot, type IndexEntry, type OpKind, type Repo, type Work, type World } from "./world.ts";
import type { ErrCode } from "./errors.ts";
import { headId } from "./refs.ts";
import { editFile } from "./files.ts";

export type Tone = "added" | "removed" | "branch" | "remote" | "head" | "dim";
export interface Span { text: string; tone?: Tone }
// "out" is git's stdout, "err" is git's stderr, "note" is the simulator talking. "hint" arrives later.
export interface Line { kind: "out" | "err" | "hint" | "note"; spans: Span[] }
export type Event =
  | { type: "commit"; repo: string; id: string }
  | { type: "ref"; repo: string; name: string; from?: string; to?: string }
  | { type: "head"; repo: string; from: string; to: string }
  | { type: "files" | "staged" | "unstaged" | "conflict"; repo: string; paths: string[] }
  | { type: "copy"; repo: string; pairs: [string, string][] }
  | { type: "merge"; repo: string; id: string; fast: boolean }
  | { type: "op"; repo: string; kind: OpKind; state: "start" | "done" | "abort" }
  | { type: "stash"; repo: string; dir: "save" | "back"; id: string };
export interface Result { lines: Line[]; events: Event[]; code: number; err?: ErrCode }
export type Action = { type: "edit"; path: string; text: string | null };

export interface Ctx {
  world: World;
  repo: Repo;
  work: Work;
  name: string;
  out(text: string | Span[]): void;
  err(text: string): void;
  note(text: string): void;
  emit(e: Event): void;
  // For a command that stops half way on purpose: keeps the state and returns the exit code.
  stop(code: ErrCode, exit: number): number;
}

// Thrown by fail(). The command then changed nothing.
export class Fail {
  code: ErrCode;
  exit: number;
  lines: string[];
  constructor(code: ErrCode, exit: number, lines: string[]) { this.code = code; this.exit = exit; this.lines = lines; }
}

export function fail(code: ErrCode, exit: number, ...lines: string[]): never {
  throw new Fail(code, exit, lines);
}

const plain = (kind: Line["kind"], text: string): Line => ({ kind, spans: [{ text }] });
const staged = (entry: IndexEntry | undefined, inHead: string | undefined) => (entry ? entry.id ?? "conflict" : undefined) !== inHead;

// Works out what moved by comparing the world before and after a command.
function derived(before: { repos: Record<string, Repo> }, w: World, said: Event[]): Event[] {
  const fresh: Event[] = [];
  const rest: Event[] = [];
  for (const repo of Object.keys(w.repos)) {
    const now = w.repos[repo];
    const was: Repo = Object.hasOwn(before.repos, repo) ? before.repos[repo] : { commits: {}, refs: {}, head: now.head };
    for (const id of Object.keys(now.commits)) if (!Object.hasOwn(was.commits, id)) fresh.push({ type: "commit", repo, id });
    for (const name of [...new Set([...Object.keys(was.refs), ...Object.keys(now.refs)])].sort()) {
      const from = Object.hasOwn(was.refs, name) ? was.refs[name] : undefined;
      const to = Object.hasOwn(now.refs, name) ? now.refs[name] : undefined;
      if (from === to) continue;
      const e: Event = { type: "ref", repo, name };
      if (from) e.from = from;
      if (to) e.to = to;
      rest.push(e);
    }
    if (was.head !== now.head) rest.push({ type: "head", repo, from: was.head, to: now.head });
    if (!now.work || !was.work) continue;
    const a = was.work, b = now.work;
    const own = <T>(o: Record<string, T>, k: string): T | undefined => (Object.hasOwn(o, k) ? o[k] : undefined);
    const files = [...new Set([...Object.keys(a.files), ...Object.keys(b.files)])].filter((p) => own(a.files, p) !== own(b.files, p)).sort();
    if (files.length) rest.push({ type: "files", repo, paths: files });
    const headWas = filesAt(w.objects, headId(was)), headNow = filesAt(w.objects, headId(now));
    const on: string[] = [], off: string[] = [];
    for (const p of [...new Set([...Object.keys(a.index), ...Object.keys(b.index)])].sort()) {
      const x = own(a.index, p), y = own(b.index, p);
      if (JSON.stringify(x) === JSON.stringify(y)) continue;
      if (staged(y, own(headNow, p))) on.push(p);
      else if (staged(x, own(headWas, p))) off.push(p);
    }
    if (on.length) rest.push({ type: "staged", repo, paths: on });
    if (off.length) rest.push({ type: "unstaged", repo, paths: off });
  }
  return [...fresh, ...said, ...rest];
}

// Runs one input. It never throws, and when the input fails the world is put back as it was.
export function guarded(w: World, body: (ctx: Ctx) => number | void): Result {
  w.clock += 60;
  const snap = snapshot(w);
  const lines: Line[] = [];
  const said: Event[] = [];
  let stopped: ErrCode | undefined;
  try {
    const repo = w.repos[w.me];
    if (!repo.work) throw new Error("no working folder");
    const ctx: Ctx = {
      world: w, repo, work: repo.work, name: w.me,
      out: (text) => { lines.push(typeof text === "string" ? plain("out", text) : { kind: "out", spans: text }); },
      err: (text) => { lines.push(plain("err", text)); },
      note: (text) => { lines.push(plain("note", text)); },
      emit: (e) => { said.push(e); },
      stop: (code, exit) => { stopped = code; return exit; },
    };
    const code = body(ctx) ?? 0;
    if (code !== 0 && !stopped) throw new Error("a failing command must name its error");
    const result: Result = { lines, events: derived(JSON.parse(snap), w, said), code };
    if (code !== 0) result.err = stopped;
    return result;
  } catch (e) {
    restore(w, snap);
    if (e instanceof Fail) {
      const kind = e.code.startsWith("sim.") ? "note" : "err";
      return { lines: e.lines.map((text) => plain(kind, text)), events: [], code: e.exit, err: e.code };
    }
    return { lines: [plain("note", "The simulator hit a bug with this command. Nothing was changed.")], events: [], code: 70, err: "sim.crash" };
  }
}

// Things that happen without a command: for now, the learner's own file edits.
export function act(w: World, a: Action): Result {
  return guarded(w, (ctx) => {
    if (!a || a.type !== "edit" || typeof a.path !== "string" || (a.text !== null && typeof a.text !== "string")) {
      fail("sim.bad-action", 2, "The simulator does not know this action.");
    }
    editFile(ctx, a.path, a.text);
  });
}
