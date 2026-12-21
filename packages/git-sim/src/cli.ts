import { filesAt } from "./objects.ts";
import { HOME, restore, snapshot, type IndexEntry, type OpKind, type Repo, type Work, type World } from "./world.ts";
import type { ErrCode } from "./errors.ts";
import { headId } from "./refs.ts";
import { editFile } from "./files.ts";
import { GIT, TEXT_LEVEL } from "./git/index.ts";
import { SHELL_COMMANDS, echo } from "./shell.ts";
import { inProject, laptopOf } from "./places.ts";
import { clone } from "./git/clone.ts";
import { gh } from "./gh/index.ts";
import { teammatePush, type PushAction } from "./actions.ts";
import { prAction, reviewPr, type CloseAction, type MergeAction, type ReviewAction } from "./github.ts";

export type Tone = "added" | "removed" | "branch" | "remote" | "head" | "stash" | "dim" | "cmd"; // cmd: a command the page can turn into a button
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
  | { type: "stash"; repo: string; dir: "save" | "back"; id: string }
  | { type: "transfer"; from: string; to: string; ids: string[] } // commits copied between places, oldest first
  | { type: "place"; repo: string; how: "fork" | "clone" }
  | { type: "rejected"; repo: string; to: string; refs: string[]; reason: "non-fast-forward" | "fetch-first" | "stale" | "no-rights" }
  | { type: "pr"; number: number; change: "opened" | "updated" | "review" | "merged" | "closed" }
  | { type: "cwd"; from: string; to: string }
  | { type: "clear" };
export interface Result { lines: Line[]; events: Event[]; code: number; err?: ErrCode; fill?: string; at?: At } // fill: text for the input
export interface At { part: number; line: number } // which part of a chain failed, and where its lines start
export type Action = { type: "edit"; path: string; text: string | null } | PushAction | ReviewAction | MergeAction | CloseAction;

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
  // Commits a transfer brought get no commit event: the transfer already shows them.
  const brought = new Set(said.flatMap((e) => (e.type === "transfer" ? e.ids.map((id) => `${e.to} ${id}`) : [])));
  for (const repo of Object.keys(w.repos)) {
    const now = w.repos[repo];
    const was: Repo = Object.hasOwn(before.repos, repo) ? before.repos[repo] : { commits: {}, refs: {}, head: now.head };
    for (const id of Object.keys(now.commits)) if (!Object.hasOwn(was.commits, id) && !brought.has(`${repo} ${id}`)) fresh.push({ type: "commit", repo, id });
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
export function guarded(w: World, body: (env: Env) => number | void, tick = true): Result {
  if (tick) w.clock += 60;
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
    tidyDirs(w);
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

// Empty folders: once a file is inside one, or another folder, it is no longer empty.
function tidyDirs(w: World): void {
  const work = laptopOf(w)?.work;
  if (!work || !work.dirs.length) return;
  const files = Object.keys(work.files);
  const full = (d: string) => files.some((f) => f.startsWith(d + "/")) || work.dirs.some((o) => o.startsWith(d + "/"));
  work.dirs = work.dirs.filter((d) => !full(d)).sort();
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
    if (a && a.type === "push") return teammatePush(env, a);
    if (a && a.type === "review") return reviewPr(env, a);
    if (a && (a.type === "merge-pr" || a.type === "close-pr")) return prAction(env, a);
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
  ">": 'The simulator knows > only after echo, like: echo "text" > notes.txt',
  "<": "The simulator does not know redirection (<) yet.",
  "*": 'The simulator does not know wildcards (*) yet. Name the files, or use "git add ." for everything.',
  "$": "The simulator does not know variables ($) yet. Use single quotes to type a plain $.",
  "`": "The simulator does not know backticks (`) yet.",
  "(": "The simulator does not know brackets like ( in a command yet.",
  ")": "The simulator does not know brackets like ) in a command yet.",
  "&": "The simulator does not know & (run in the background). Use && to run a command after another.",
  "~": "The simulator knows ~ (your home folder) only after cd.",
  empty: "This line has an empty command next to && or ;.",
  "\n": "The simulator takes one line at a time.",
};

export type Tokens = { words: string[] } | { err: ErrCode; what: string };

// One command of a line. then: how the next one runs. to: where echo writes.
export interface Part { words: string[]; then: "&&" | ";" | null; to?: { path: string; append: boolean } }
export type Parsed = { parts: Part[]; ends: number[] } | { err: ErrCode; what: string }; // ends: where each part ends in the line

// Splits a line the way bash does: commands joined by && and ;, words, quotes, backslashes, # comments.
export function parseLine(line: string): Parsed {
  if (line.length > MAX_LINE) return { err: "sim.too-long", what: "long" };
  const curly = CURLY.exec(line);
  if (curly) return { err: "sim.curly-quotes", what: curly[0] };
  const parts: Part[] = [];
  const ends: number[] = [];
  let stop = line.length; // where a # comment starts
  let words: string[] = [];
  let word = "";
  let open = false; // a word has started, even if it is still empty ("")
  let to: Part["to"];
  let redirect: { append: boolean } | null = null; // a > is waiting for its file name
  const no = (what: string) => ({ err: "sim.not-supported" as const, what });
  const end = () => {
    if (open && redirect) { to = { path: word, append: redirect.append }; redirect = null; }
    else if (open) words.push(word);
    word = ""; open = false;
  };
  // Ends one command. An empty one is bash's syntax error, except after a last ;.
  const close = (then: Part["then"], at: number): { err: ErrCode; what: string } | null => {
    end();
    if (redirect) return no(">");
    if (!words.length) {
      if (then !== null || to || parts.at(-1)?.then === "&&") return no("empty");
      return null;
    }
    parts.push(to ? { words, then, to } : { words, then });
    let e = at;
    while (e > 0 && (line[e - 1] === " " || line[e - 1] === "\t")) e--;
    ends.push(e);
    words = []; to = undefined;
    return null;
  };
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === " " || ch === "\t") { end(); continue; }
    if (ch === "'") {
      const shut = line.indexOf("'", i + 1);
      if (shut < 0) return { err: "sim.unclosed-quote", what: "quote" };
      word += line.slice(i + 1, shut); open = true; i = shut; continue;
    }
    if (ch === '"') {
      open = true;
      for (i++; ; i++) {
        if (i >= line.length) return { err: "sim.unclosed-quote", what: "quote" };
        const q = line[i];
        if (q === '"') break;
        if (q === "\\" && i + 1 < line.length && '"\\$`\n'.includes(line[i + 1])) { if (line[i + 1] !== "\n") word += line[i + 1]; i++; continue; }
        if (q === "`" || (q === "$" && /[A-Za-z0-9_{(?!@#*$-]/.test(line[i + 1] ?? ""))) return no(q);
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
    if (ch === "#" && !open) { stop = i; break; }
    if (ch === ";" || (ch === "&" && line[i + 1] === "&")) {
      const bad = close(ch === ";" ? ";" : "&&", i);
      if (bad) return bad;
      if (ch === "&") i++;
      continue;
    }
    if (ch === ">") {
      if (open && /^\d+$/.test(word)) return no(">"); // 2> and friends name another output
      end();
      if (words[0] !== "echo" || to || redirect) return no(">");
      redirect = { append: line[i + 1] === ">" };
      if (redirect.append) i++;
      continue;
    }
    if (ch === "~" && !open) {
      if (words[0] !== "cd" || !/^[\s/;&]?$/.test(line[i + 1] ?? "")) return no("~");
      word += HOME; open = true; continue;
    }
    if (ch !== "~" && Object.hasOwn(SHELL, ch)) return no(ch); // ~ inside a word, like HEAD~2, is plain
    word += ch; open = true;
  }
  const bad = close(null, stop);
  return bad ?? { parts, ends };
}


// One command's words, for code that takes a single command.
export function tokenize(line: string): Tokens {
  const p = parseLine(line);
  if ("err" in p) return p;
  if (p.parts.length > 1 || p.parts[0]?.then === "&&") return { err: "sim.not-supported", what: "&" };
  if (p.parts[0]?.to) return { err: "sim.not-supported", what: ">" };
  return { words: p.parts[0]?.words ?? [] };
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

// Git commands that may run outside the project.
export const TOP_GIT: Record<string, TopHandler> = { clone };

// Real git commands that the simulator does not have yet.
const NOT_YET = new Set(["tag", "rm", "mv", "init", "bisect", "blame", "config", "clean", "worktree", "submodule", "grep", "describe", "gc",
  "apply", "am", "format-patch", "notes", "shortlog", "rev-parse", "ls-files", "cat-file", "help", "version",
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
// The known names closest to a mistyped word, or none when nothing is close.
export function nearest(word: string, names: string[]): string[] {
  if (word.length > 30) return [];
  const scored = names.map((name) => ({ name, d: distance(word, name) }));
  const best = Math.min(...scored.map((s) => s.d));
  if (best > 2 || best >= word.length) return [];
  const near = scored.filter((s) => s.d === best).map((s) => s.name);
  const same = near.filter((n) => n[0] === word[0]); // a typo rarely changes the first letter
  return same.length ? same : near;
}

// Runs one command line.
const EDITORS = new Set(["vim", "vi", "nvim", "nano", "emacs", "code", "gedit", "micro"]);

// One command of a line: git, a shell command, or a note about what the simulator lacks.
function runPart(env: Env, part: Part): number | void {
  const [program, sub, ...argv] = part.words;
  if (program === "echo") return echo(env, part.words.slice(1), part.to);
  if (Object.hasOwn(SHELL_COMMANDS, program)) return SHELL_COMMANDS[program](env, part.words.slice(1));
  if (EDITORS.has(program)) fail("sim.editor", 2, 'This simulator has no text editor. Click a file in the Files panel to edit it, or type: echo "text" > file');
  if (program === "gh") return gh(env, part.words.slice(1));
  if (program !== "git") {
    const near = nearest(program, ["git", "gh", ...Object.keys(SHELL_COMMANDS)]);
    fail("sim.unknown-command", 2, `This simulator does not know the command "${program}". ${near.length ? `Did you mean ${near[0]}?` : "It knows git, gh and a few shell commands: type help to see them."}`);
  }
  if (sub === undefined) fail("sim.not-yet", 2, 'Type a command after git, for example: git status');
  if (Object.hasOwn(TOP_GIT, sub)) return TOP_GIT[sub](env, argv);
  if (Object.hasOwn(GIT, sub)) return GIT[sub](inRepo(env), argv);
  if (NOT_YET.has(sub) || sub.startsWith("-")) fail("sim.not-yet", 2, `The simulator does not have "git ${sub}" yet.`);
  const near = nearest(sub, [...Object.keys(GIT), ...Object.keys(TOP_GIT), ...NOT_YET]);
  const more = near.length ? ["", `The most similar command${near.length > 1 ? "s are" : " is"}`, ...near.map((n) => "\t" + n)] : [];
  fail("git.unknown-command", 1, `git: '${sub}' is not a git command. See 'git --help'.`, ...more);
}

// After git commit with no -m, the page gets the line back with -m "" added to that part.
function withFill(r: Result, line: string, ends: number[]): Result {
  if (r.err !== "sim.no-editor" || !r.at) return r;
  const e = ends[r.at.part];
  return { ...r, fill: `${line.slice(0, e)} -m ""${line.slice(e)}`.trim() };
}

// Runs a line like bash: && runs the next part only after a success, ; always does.
// The clock moves once. A simulator limit in any part undoes the whole line.
export function exec(w: World, line: string): Result {
  const parsed = parseLine(String(line ?? ""));
  if ("err" in parsed) return guarded(w, () => fail(parsed.err, 2, tokenNote(parsed.err, parsed.what)));
  w.clock += 60;
  const { parts } = parsed;
  const snap = parts.length > 1 ? snapshot(w) : "";
  const lines: Line[] = [];
  const events: Event[] = [];
  let code = 0;
  let err: ErrCode | undefined;
  let at: At = { part: 0, line: 0 };
  for (let i = 0; i < parts.length; i++) {
    if (i > 0 && parts[i - 1].then === "&&" && code !== 0) continue;
    const r = guarded(w, (env) => runPart(env, parts[i]), false);
    if (r.err?.startsWith("sim.") && parts.length > 1) {
      restore(w, snap);
      const all = [...r.lines, plain("note", "Nothing in this line ran, so nothing changed.")];
      return withFill({ lines: all, events: [], code: r.code, err: r.err, at: { part: i, line: 0 } }, line, parsed.ends);
    }
    at = { part: i, line: lines.length };
    lines.push(...r.lines);
    events.push(...r.events);
    code = r.code;
    err = r.err;
  }
  return code === 0 ? { lines, events, code } : withFill({ lines, events, code, err, at }, line, parsed.ends);
}

// How closely the tests compare a command's words with real git's: exactly, by shape, or not at all.
export function TEXT_LEVEL_OF(words: string[]): "exact" | "shape" | "ours" {
  if (words[0] === "git") return TEXT_LEVEL[words[1]] ?? "exact";
  return words[0] === "gh" || words[0] === "ls" || words[0] === "help" || words[0] === "clear" ? "ours" : "exact";
}
