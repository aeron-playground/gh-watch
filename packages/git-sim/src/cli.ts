import { filesAt } from "./objects.ts";
import { restore, snapshot, type IndexEntry, type OpKind, type Repo, type Work, type World } from "./world.ts";
import type { ErrCode } from "./errors.ts";
import { headId } from "./refs.ts";
import { editFile } from "./files.ts";
import { GIT } from "./git/index.ts";
import { inProject, laptopOf } from "./places.ts";

export type Tone = "added" | "removed" | "branch" | "remote" | "head" | "stash" | "dim";
export interface Span { text: string; tone?: Tone }
export interface Line {
  kind: "out" | "err" | "hint" | "note"; // git's stdout or stderr, a hint (from milestone 2), or a simulator note
  spans: Span[];
}
export type Event =
  | { type: "commit"; repo: string; id: string }
  | { type: "ref"; repo: string; name: string; from?: string; to?: string }
  | { type: "head"; repo: string; from: string; to: string }
  | { type: "files" | "staged" | "unstaged" | "conflict"; repo: string; paths: string[] }
  | { type: "copy"; repo: string; pairs: [string, string][] }
  | { type: "merge"; repo: string; id: string; fast: boolean }
  | { type: "op"; repo: string; kind: OpKind; state: "start" | "done" | "abort" | "quit" }
  | { type: "stash"; repo: string; dir: "save" | "back"; id: string };
export interface Result { lines: Line[]; events: Event[]; code: number; err?: ErrCode }
export type Action = { type: "edit"; path: string; text: string | null };

// What every command gets. Git commands that need the project get a Ctx instead.
export interface Env {
  world: World;
  out(text: string | Span[]): void;
  err(text: string): void;
  note(text: string): void;
  emit(e: Event): void;
  // For a command that stops half way on purpose: keeps the state and returns the exit code.
  stop(code: ErrCode, exit: number): number;
}
export interface Ctx extends Env { repo: Repo; work: Work; name: string }
// A command that may run outside the project: the shell, gh, git clone.
export type TopHandler = (env: Env, argv: string[]) => number | void;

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
export function guarded(w: World, body: (env: Env) => number | void): Result {
  w.clock += 60;
  const snap = snapshot(w);
  const lines: Line[] = [];
  const said: Event[] = [];
  let stopped: ErrCode | undefined;
  try {
    const env: Env = {
      world: w,
      out: (text) => { lines.push(typeof text === "string" ? plain("out", text) : { kind: "out", spans: text }); },
      err: (text) => { lines.push(plain("err", text)); },
      note: (text) => { lines.push(plain("note", text)); },
      emit: (e) => { said.push(e); },
      stop: (code, exit) => { stopped = code; return exit; },
    };
    const code = body(env) ?? 0;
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

// The project, for a git command. Outside it, git's own error.
export function inRepo(env: Env): Ctx {
  if (!inProject(env.world)) fail("git.no-repo", 128, "fatal: not a git repository (or any of the parent directories): .git");
  const repo = env.world.repos[env.world.me];
  if (!repo.work) throw new Error("no working folder");
  return { ...env, repo, work: repo.work, name: env.world.me };
}

// A context for reading a world outside a command, for tests and the page. It prints nothing.
export function ctxOf(w: World): Ctx {
  const repo = w.repos[w.me];
  if (!repo.work) throw new Error("no working folder");
  return { world: w, repo, work: repo.work, name: w.me, out() {}, err() {}, note() {}, emit() {}, stop: (_code, exit) => exit };
}

// Things that happen without a command: for now, the learner's own file edits.
export function act(w: World, a: Action): Result {
  return guarded(w, (env) => {
    if (!a || a.type !== "edit" || typeof a.path !== "string" || (a.text !== null && typeof a.text !== "string")) {
      fail("sim.bad-action", 2, "The simulator does not know this action.");
    }
    if (!laptopOf(w)) fail("sim.bad-action", 2, "There is no project on this computer yet.");
    const repo = w.repos[w.me];
    editFile({ ...env, repo, work: repo.work!, name: w.me }, a.path, a.text);
  });
}

const MAX_LINE = 2000;
const CURLY = /[“”‘’]/;
const SPACE = /[\u00a0\u1680\u2000-\u200b\u202f\u205f\u3000\ufeff]/; // spaces a web page uses that a terminal does not split on
const DASH = /[\u2010-\u2015\u2212]/; // dashes a web page puts where an option has plain - or --
const SHELL: Record<string, string> = {
  "|": "The simulator does not know pipes (|) yet. Type one git command at a time.",
  ">": "The simulator does not know redirection (>) yet.",
  "<": "The simulator does not know redirection (<) yet.",
  "*": 'The simulator does not know wildcards (*) yet. Name the files, or use "git add ." for everything.',
  "$": "The simulator does not know variables ($) yet. Use single quotes to type a plain $.",
  "`": "The simulator does not know backticks (`) yet.",
  "(": "The simulator does not know brackets like ( in a command yet.",
  ")": "The simulator does not know brackets like ) in a command yet.",
  "&&": "The simulator does not know && yet. Type one command at a time.",
  "&": "The simulator does not know & yet. Type one command at a time.",
  ";": "The simulator does not know ; yet. Type one command at a time.",
  "~": "The simulator does not know ~ (your home folder) yet.",
  "\n": "The simulator takes one line at a time.",
};

export type Tokens = { words: string[] } | { err: ErrCode; what: string };

// Splits a line into words the way a shell does: quotes, backslashes, and # comments.
export function tokenize(line: string): Tokens {
  if (line.length > MAX_LINE) return { err: "sim.too-long", what: "long" };
  const curly = CURLY.exec(line);
  if (curly) return { err: "sim.curly-quotes", what: curly[0] };
  const words: string[] = [];
  let word = "";
  let open = false; // a word has started, even if it is still empty ("")
  const end = () => { if (open) words.push(word); word = ""; open = false; };
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === " " || ch === "\t") { end(); continue; }
    if (ch === "'") {
      const close = line.indexOf("'", i + 1);
      if (close < 0) return { err: "sim.unclosed-quote", what: "quote" };
      word += line.slice(i + 1, close); open = true; i = close; continue;
    }
    if (ch === '"') {
      open = true;
      for (i++; ; i++) {
        if (i >= line.length) return { err: "sim.unclosed-quote", what: "quote" };
        const q = line[i];
        if (q === '"') break;
        if (q === "\\" && i + 1 < line.length && '"\\$`\n'.includes(line[i + 1])) { if (line[i + 1] !== "\n") word += line[i + 1]; i++; continue; }
        if (q === "`" || (q === "$" && /[A-Za-z0-9_{(?!@#*$-]/.test(line[i + 1] ?? ""))) return { err: "sim.not-supported", what: q };
        word += q;
      }
      continue;
    }
    if (ch === "\\") {
      if (i + 1 >= line.length) return { err: "sim.unclosed-quote", what: "quote" };
      if (line[i + 1] !== "\n") { word += line[i + 1]; open = true; }
      i++; continue;
    }
    if (SPACE.test(ch)) return { err: "sim.odd-space", what: ch };
    if (DASH.test(ch) && !open) return { err: "sim.odd-dash", what: ch };
    if (ch === "#" && !open) break;
    if (ch === "~" && !open) return { err: "sim.not-supported", what: "~" };
    if (ch === "&" && line[i + 1] === "&") return { err: "sim.not-supported", what: "&&" };
    if (ch !== "~" && Object.hasOwn(SHELL, ch)) return { err: "sim.not-supported", what: ch };
    word += ch; open = true;
  }
  end();
  return { words };
}

function tokenNote(err: ErrCode, what: string): string {
  if (err === "sim.too-long") return "That line is too long for the simulator.";
  const code = `U+${what.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`;
  if (err === "sim.odd-space") return `This line has an unusual space (${code}), often pasted from a web page. Type a plain space instead.`;
  if (err === "sim.odd-dash") return `This line has the dash ${what} (${code}) where an option needs a plain - or --. Type the minus key instead.`;
  if (err === "sim.curly-quotes") return `This line has curly quotes like ${what}. A terminal needs straight quotes: " or '.`;
  if (err === "sim.unclosed-quote") return "A quote was opened but never closed. Add the closing quote.";
  return SHELL[what];
}

export interface Args { opts: Record<string, string[] | true>; args: string[]; paths: string[] | null }

// Reads flags. `flags` says which exist and which take a value. `paths` is what follows "--".
export function parseArgs(words: string[], flags: Record<string, "flag" | "value">, aliases: Record<string, string> = {}): Args {
  const opts: Record<string, string[] | true> = {};
  const args: string[] = [];
  let paths: string[] | null = null;
  const kind = (f: string) => (Object.hasOwn(flags, f) ? flags[f] : undefined);
  const unknown = (f: string): never => fail("sim.unknown-flag", 2, `The simulator does not know the option ${f} here.`);
  const needs = (f: string): never => fail("git.flag-needs-value", 129,
    f.startsWith("--") ? `error: option \`${f.slice(2)}' requires a value` : `error: switch \`${f.slice(1)}' requires a value`);
  const set = (f: string, value?: string) => {
    const key = Object.hasOwn(aliases, f) ? aliases[f] : f;
    if (value === undefined) { opts[key] = true; return; }
    const had = Object.hasOwn(opts, key) ? opts[key] : undefined;
    if (Array.isArray(had)) had.push(value); else opts[key] = [value];
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === "--") { paths = words.slice(i + 1); break; }
    if (w.startsWith("--")) {
      const eq = w.indexOf("=");
      const f = eq < 0 ? w : w.slice(0, eq);
      const k = kind(f);
      if (!k || (k === "flag" && eq >= 0)) unknown(f);
      if (k === "flag") set(f);
      else if (eq >= 0) set(f, w.slice(eq + 1));
      else if (i + 1 < words.length) set(f, words[++i]);
      else needs(f);
      continue;
    }
    if (w.length > 1 && w[0] === "-") {
      if (/^-\d+$/.test(w) && kind("-n") === "value") { set("-n", w.slice(1)); continue; }
      for (let j = 1; j < w.length; j++) {
        const f = "-" + w[j];
        const k = kind(f);
        if (!k) unknown(f);
        if (k === "flag") { set(f); continue; }
        if (j + 1 < w.length) set(f, w.slice(j + 1));
        else if (i + 1 < words.length) set(f, words[++i]);
        else needs(f);
        break;
      }
      continue;
    }
    args.push(w);
  }
  return { opts, args, paths };
}

export type Handler = (ctx: Ctx, argv: string[]) => number | void;

// Real git commands that the simulator does not have yet.
const NOT_YET = new Set(["tag", "rm", "mv", "init", "bisect", "blame", "config", "clean", "worktree", "submodule", "grep", "describe", "gc",
  "apply", "am", "format-patch", "notes", "shortlog", "rev-parse", "ls-files", "cat-file", "help", "version", "remote", "fetch", "pull", "push", "clone",
  "stage", "difftool", "mergetool", "refs", "show-branch", "range-diff", "sparse-checkout", "archive", "bundle", "fsck", "prune", "maintenance",
  "whatchanged", "ls-tree", "show-ref", "rerere", "cherry", "gui", "svn"]);

// Steps to turn a into b: add, drop or change a letter, or swap two neighbours.
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

// The git commands closest to a mistyped one, or none when nothing is close.
function similar(word: string): string[] {
  if (word.length > 30) return [];
  const scored = [...Object.keys(GIT), ...NOT_YET].map((name) => ({ name, d: distance(word, name) }));
  const best = Math.min(...scored.map((s) => s.d));
  if (best > 2 || best >= word.length) return [];
  const near = scored.filter((s) => s.d === best).map((s) => s.name);
  const same = near.filter((n) => n[0] === word[0]); // a typo rarely changes the first letter
  return same.length ? same : near;
}

// Runs one command line.
export function exec(w: World, line: string): Result {
  return guarded(w, (env) => {
    const t = tokenize(String(line ?? ""));
    if ("err" in t) fail(t.err, 2, tokenNote(t.err, t.what));
    const [program, sub, ...argv] = t.words;
    if (program === undefined) return;
    if (program !== "git") fail("sim.unknown-command", 2, `This simulator does not know the command "${program}". It knows git commands.`);
    if (sub === undefined) fail("sim.not-yet", 2, 'Type a command after git, for example: git status');
    if (Object.hasOwn(GIT, sub)) return GIT[sub](inRepo(env), argv);
    if (NOT_YET.has(sub) || sub.startsWith("-")) fail("sim.not-yet", 2, `The simulator does not have "git ${sub}" yet.`);
    const near = similar(sub);
    const more = near.length ? ["", `The most similar command${near.length > 1 ? "s are" : " is"}`, ...near.map((n) => "\t" + n)] : [];
    fail("git.unknown-command", 1, `git: '${sub}' is not a git command. See 'git --help'.`, ...more);
  });
}
