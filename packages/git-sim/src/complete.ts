import { GIT } from "./git/index.ts";
import { inProject, laptopOf } from "./places.ts";
import { SHELL_COMMANDS } from "./shell.ts";
import { HOME, WORK_DIR, type Repo, type World } from "./world.ts";

const GH_WORDS: Record<string, string[]> = { "": ["auth", "pr", "repo"], auth: ["status"], repo: ["clone", "fork", "sync"],
  pr: ["checkout", "close", "create", "list", "merge", "status", "view"] };
const NAMES_BRANCHES = new Set(["checkout", "merge", "rebase", "log", "diff", "reset", "cherry-pick", "revert"]); // these take labels too
const TALKS_TO_REMOTE = new Set(["push", "fetch", "pull"]);
const TAKES_PATHS = new Set(["add", "restore", "rm"]);

const under = (repo: Repo, prefix: string) => Object.keys(repo.refs).filter((r) => r.startsWith(prefix) && !r.endsWith("/HEAD")).map((r) => r.slice(prefix.length));

// Files and folders under the word's folder part, from the shell's folder. Folders end with /.
function paths(w: World, repo: Repo, word: string, withIndex: boolean, foldersOnly: boolean): string[] {
  const work = repo.work!, rel = w.cwd === WORK_DIR ? "" : w.cwd.slice(WORK_DIR.length + 1) + "/";
  const dir = word.slice(0, word.lastIndexOf("/") + 1), from = rel + dir;
  const all = [...Object.keys(work.files), ...(withIndex ? Object.keys(work.index) : []), ...work.dirs.map((d) => d + "/")];
  const out: string[] = [];
  for (const p of all) {
    if (!p.startsWith(from) || p === from) continue;
    const rest = p.slice(from.length), cut = rest.indexOf("/");
    if (cut >= 0) out.push(dir + rest.slice(0, cut + 1));
    else if (!foldersOnly) out.push(dir + rest);
  }
  return out;
}

// What can come in the word's place, before matching it against the word.
function names(w: World, words: string[], word: string): string[] {
  const laptop = laptopOf(w), here = inProject(w);
  const inside = !!laptop && (w.cwd === WORK_DIR || w.cwd.startsWith(WORK_DIR + "/"));
  const [program, sub, ...rest] = words;
  if (program === undefined) return ["git", "gh", ...Object.keys(SHELL_COMMANDS)];
  if (program === "gh") {
    if (words.length < 3) return GH_WORDS[sub ?? ""] ?? [];
    const numbered = sub === "pr" && ["view", "checkout", "merge", "close"].includes(rest[0]) && rest.length === 1;
    return numbered && here ? w.github.prs.map((p) => String(p.number)) : [];
  }
  if (program === "cd") return words.length > 1 ? [] : inside ? paths(w, laptop!, word, false, true) : laptop && w.cwd === HOME ? ["lumen"] : [];
  if (program === "cat" || program === "rm") return inside ? paths(w, laptop!, word, false, false) : [];
  if (program !== "git") return [];
  if (words.length === 1) return here ? [...Object.keys(GIT), "clone"] : ["clone"]; // clone is the one git command that runs outside a project
  if (!here) return [];
  const repo = laptop!, local = under(repo, "refs/heads/"), args = rest.filter((x) => !x.startsWith("-"));
  if (rest.some((x) => /^--(ours|theirs)?$/.test(x)) || TAKES_PATHS.has(sub)) return paths(w, repo, word, true, false);
  if (TALKS_TO_REMOTE.has(sub)) {
    const remotes = Object.keys(repo.remotes ?? {});
    if (!args.length) return remotes;
    if (args.length > 1 || !remotes.includes(args[0])) return [];
    return sub === "push" ? local : under(repo, `refs/remotes/${args[0]}/`); // push sends your branches, fetch and pull take the remote's
  }
  if (sub === "remote") return !args.length ? ["add", "remove", "rename"] : args.length === 1 && args[0] !== "add" ? Object.keys(repo.remotes ?? {}) : [];
  if (sub === "branch") return rest.some((x) => x === "-d" || x === "-D" || x === "--delete") ? local : [];
  if (sub === "switch") return local;
  return NAMES_BRANCHES.has(sub) ? [...local, ...under(repo, "refs/remotes/")] : [];
}

// What Tab offers: where the last word starts, and the names it can become, sorted and without repeats.
export function complete(w: World, text: string): { start: number; options: string[] } {
  const word = /\S*$/.exec(text)![0], start = text.length - word.length;
  const before = text.slice(0, start).split(/\s+/).filter(Boolean);
  const cut = Math.max(before.lastIndexOf("&&"), before.lastIndexOf(";"), before.lastIndexOf("||")); // only the last command of the line
  const options = [...new Set(names(w, before.slice(cut + 1), word))].filter((n) => n.startsWith(word)).sort();
  return { start, options };
}
