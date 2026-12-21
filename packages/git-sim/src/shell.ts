import { TOP_GIT, fail, type Ctx, type Env, type Part, type TopHandler } from "./cli.ts";
import { PR_WORDS, REPO_WORDS } from "./gh/index.ts"; // through index.ts, so its GH table loads after pr.ts and repo.ts
import { editFile } from "./files.ts";
import { GIT } from "./git/index.ts";
import { laptopOf } from "./places.ts";
import { HOME, WORK_DIR, type Work } from "./world.ts";

type Kind = "file" | "dir" | null;

// What a project path is: a file, a folder (with files or empty), or nothing.
function kindOf(work: Work, p: string): Kind {
  if (p === "") return "dir";
  if (Object.hasOwn(work.files, p)) return "file";
  const under = p + "/";
  if (work.dirs.some((d) => d === p || d.startsWith(under)) || Object.keys(work.files).some((f) => f.startsWith(under))) return "dir";
  return null;
}
const parentOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");

// The project, for a shell command that touches files.
function project(env: Env): Ctx {
  const repo = laptopOf(env.world);
  if (!repo?.work) fail("sim.not-supported", 2, "There is no project on this computer yet. Clone it first, then type cd lumen.");
  if (env.world.cwd !== WORK_DIR) fail("sim.not-supported", 2, "The simulator keeps files only in the project folder. Type cd lumen first.");
  return { ...env, repo, work: repo.work, name: env.world.me };
}

// A typed path as a path inside the project ("" is the top folder).
function inside(raw: string): string {
  const p = raw.replace(/^(\.\/)+/, "").replace(/\/+$/, "");
  if (p === "" || p === ".") return "";
  const parts = p.split("/");
  if (raw.startsWith("/") || parts.some((s) => s === ".." || s === "." || s === "")) {
    fail("sim.not-supported", 2, "The simulator works with paths inside the project, like src/server.js.");
  }
  if (parts[0] === ".git") fail("sim.not-supported", 2, "The simulator keeps the .git folder out of reach. Use git commands instead.");
  return p;
}

// Flags as one set of letters, or a note when a flag is not one of these.
function flags(argv: string[], allowed: string, cmd: string): { on: Set<string>; rest: string[] } {
  const on = new Set<string>();
  let i = 0;
  for (; i < argv.length && /^-[A-Za-z]+$/.test(argv[i]); i++) {
    for (const f of argv[i].slice(1)) {
      if (!allowed.includes(f)) fail("sim.not-supported", 2, `The simulator does not know ${cmd} -${f}.`);
      on.add(f);
    }
  }
  return { on, rest: argv.slice(i) };
}

// After a removal, bash leaves the folder it was in, even when it is now empty.
function leaveFolder(work: Work, p: string): void {
  const up = parentOf(p);
  if (up !== "" && kindOf(work, up) === null) work.dirs.push(up);
}

const cd: TopHandler = (env, argv) => {
  if (argv.length > 1) fail("shell.too-many-args", 2, "bash: cd: too many arguments");
  const to = argv[0] ?? HOME;
  if (to === "-") fail("sim.not-supported", 2, "The simulator does not know cd -. Type cd lumen or cd ..");
  const w = env.world, from = w.cwd;
  const segs = to.startsWith("/") ? [] : from.split("/").filter(Boolean);
  for (const s of to.split("/")) { if (s === "..") segs.pop(); else if (s !== "" && s !== ".") segs.push(s); }
  const dest = "/" + segs.join("/");
  const missing = () => fail("shell.no-such-file", 1, `bash: cd: ${to}: No such file or directory`);
  const work = laptopOf(w)?.work;
  if (dest === WORK_DIR && !work) missing();
  if (dest.startsWith(WORK_DIR + "/")) {
    if (!work) missing();
    const kind = kindOf(work!, dest.slice(WORK_DIR.length + 1));
    if (kind === "file") fail("shell.not-a-folder", 1, `bash: cd: ${to}: Not a directory`);
    if (kind === "dir") fail("sim.not-supported", 2, "The simulator stays in the project's top folder. Use paths like src/server.js instead.");
    missing();
  }
  if (HOME.startsWith(dest + "/") || dest === "/") fail("sim.not-supported", 2, "The simulator has only your home folder and the project folder in it.");
  if (dest !== HOME && dest !== WORK_DIR) missing();
  if (dest !== from) { w.cwd = dest; env.emit({ type: "cwd", from, to: dest }); }
};

const pwd: TopHandler = (env, argv) => {
  if (argv.length) fail("sim.not-supported", 2, "Type pwd with nothing after it.");
  env.out(env.world.cwd);
};

const ls: TopHandler = (env, argv) => {
  const { on, rest } = flags(argv, "aA1", "ls");
  if (rest.length > 1) fail("sim.not-supported", 2, "The simulator lists one folder at a time.");
  const w = env.world, work = laptopOf(w)?.work;
  let at = rest[0] ?? "";
  if (w.cwd === HOME) {
    if (at === "") { if (work) env.out("lumen"); return; }
    if (!work || !/^lumen(\/|$)/.test(at)) fail("shell.ls-missing", 2, `ls: cannot access '${at}': No such file or directory`);
    at = at.replace(/^lumen\/?/, "");
  } else if (!work) return;
  const p = inside(at);
  const kind = kindOf(work!, p);
  if (kind === null) fail("shell.ls-missing", 2, `ls: cannot access '${at}': No such file or directory`);
  if (kind === "file") { env.out(at); return; }
  const under = p === "" ? "" : p + "/";
  const names = new Set<string>();
  for (const f of [...Object.keys(work!.files), ...work!.dirs]) if (f.startsWith(under)) names.add(f.slice(under.length).split("/")[0]);
  const dots = on.has("a") ? [".", ".."] : [];
  const git = (on.has("a") || on.has("A")) && p === "" ? [".git"] : [];
  const all = [...dots, ...git, ...[...names].sort()];
  if (on.has("1")) for (const n of all) env.out(n);
  else if (all.length) env.out(all.join("  "));
};

const cat: TopHandler = (env, argv) => {
  if (!argv.length || argv.some((a) => a.startsWith("-"))) fail("sim.not-supported", 2, "Name the files to show, like: cat README.md");
  const ctx = project(env);
  let bad: "shell.no-such-file" | "shell.is-a-folder" | null = null;
  for (const raw of argv) {
    const p = inside(raw), kind = kindOf(ctx.work, p);
    if (kind === "file") { for (const l of ctx.work.files[p].split("\n").slice(0, -1)) env.out(l); continue; }
    env.err(kind === "dir" ? `cat: ${raw}: Is a directory` : `cat: ${raw}: No such file or directory`);
    bad ??= kind === "dir" ? "shell.is-a-folder" : "shell.no-such-file";
  }
  if (bad) return env.stop(bad, 1);
};

// echo prints its words, or writes them to a file with > (or adds them with >>).
export function echo(env: Env, argv: string[], to?: Part["to"]): number | void {
  if (/^-[neE]+$/.test(argv[0] ?? "")) fail("sim.not-supported", 2, `The simulator does not know echo ${argv[0]}.`);
  const said = argv.join(" ");
  if (!to) { env.out(said); return; }
  const ctx = project(env), p = inside(to.path);
  if (kindOf(ctx.work, p) === "dir") fail("shell.is-a-folder", 1, `bash: ${to.path}: Is a directory`);
  const up = kindOf(ctx.work, parentOf(p));
  if (up === "file") fail("shell.not-a-folder", 1, `bash: ${to.path}: Not a directory`);
  if (up === null) fail("shell.no-such-file", 1, `bash: ${to.path}: No such file or directory`);
  const before = to.append ? ctx.work.files[p] ?? "" : "";
  editFile(ctx, p, before + said + "\n");
}

const touch: TopHandler = (env, argv) => {
  if (!argv.length || argv.some((a) => a.startsWith("-"))) fail("sim.not-supported", 2, "Name the files to make, like: touch notes.txt");
  const ctx = project(env);
  let bad: "shell.no-such-file" | "shell.not-a-folder" | null = null;
  for (const raw of argv) {
    const p = inside(raw);
    if (kindOf(ctx.work, p) !== null) continue;
    const up = kindOf(ctx.work, parentOf(p));
    if (up === "dir") { editFile(ctx, p, ""); continue; }
    env.err(`touch: cannot touch '${raw}': ${up === "file" ? "Not a directory" : "No such file or directory"}`);
    bad ??= up === "file" ? "shell.not-a-folder" : "shell.no-such-file";
  }
  if (bad) return env.stop(bad, 1);
};

const rm: TopHandler = (env, argv) => {
  const { on, rest } = flags(argv, "rRf", "rm");
  if (!rest.length) fail("sim.not-supported", 2, "Name the files to remove, like: rm notes.txt");
  const ctx = project(env), work = ctx.work;
  const deep = on.has("r") || on.has("R");
  let bad: "shell.no-such-file" | "shell.is-a-folder" | null = null;
  for (const raw of rest) {
    const p = inside(raw);
    if (p === "") fail("sim.not-supported", 2, "The simulator does not remove the whole project folder.");
    const kind = kindOf(work, p);
    if (kind === "file") { editFile(ctx, p, null); leaveFolder(work, p); continue; }
    if (kind === "dir" && deep) {
      for (const f of Object.keys(work.files)) if (f.startsWith(p + "/")) editFile(ctx, f, null);
      work.dirs = work.dirs.filter((d) => d !== p && !d.startsWith(p + "/"));
      leaveFolder(work, p);
      continue;
    }
    if (kind === null && on.has("f")) continue;
    env.err(`rm: cannot remove '${raw}': ${kind === "dir" ? "Is a directory" : "No such file or directory"}`);
    bad ??= kind === "dir" ? "shell.is-a-folder" : "shell.no-such-file";
  }
  if (bad) return env.stop(bad, 1);
};

const mkdir: TopHandler = (env, argv) => {
  const { on, rest } = flags(argv, "p", "mkdir");
  if (!rest.length) fail("sim.not-supported", 2, "Name the folder to make, like: mkdir web");
  const ctx = project(env), work = ctx.work;
  let bad: "shell.exists" | "shell.no-such-file" | "shell.not-a-folder" | null = null;
  for (const raw of rest) {
    const p = inside(raw);
    const kind = kindOf(work, p), up = kindOf(work, parentOf(p));
    if (kind === "dir" && on.has("p")) continue;
    if (kind !== null) { env.err(`mkdir: cannot create directory '${raw}': File exists`); bad ??= "shell.exists"; continue; }
    if (up !== "dir" && !(on.has("p") && up === null)) {
      env.err(`mkdir: cannot create directory '${raw}': ${up === "file" ? "Not a directory" : "No such file or directory"}`);
      bad ??= up === "file" ? "shell.not-a-folder" : "shell.no-such-file";
      continue;
    }
    work.dirs = [...work.dirs.filter((d) => !p.startsWith(d + "/")), p].sort();
  }
  if (bad) return env.stop(bad, 1);
};

const clear: TopHandler = (env) => { env.emit({ type: "clear" }); };

const help: TopHandler = (env) => {
  env.out("This simulator knows these commands:");
  env.out("  git " + [...Object.keys(TOP_GIT), ...Object.keys(GIT)].join(", "));
  env.out(`  gh repo ${Object.keys(REPO_WORDS).join(", ")}; gh pr ${Object.keys(PR_WORDS).join(", ")}; gh auth status`);
  env.out("  " + Object.keys(SHELL_COMMANDS).join(", "));
  env.out('Join commands with && or ;. Edit files in the Files panel, or with echo "text" > file.');
};

// The shell commands the simulator knows, in the order help lists them.
export const SHELL_COMMANDS: Record<string, TopHandler> = { cd, pwd, ls, cat, echo: (env, argv) => echo(env, argv), touch, rm, mkdir, clear, help };
