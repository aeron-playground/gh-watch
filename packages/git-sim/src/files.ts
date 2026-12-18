import { fail, type Ctx } from "./cli.ts";
import type { ErrCode } from "./errors.ts";

export const MAX_LINES = 400;
export const MAX_CHARS = 20_000;
export const MAX_FILES = 60;

const PART = /^[A-Za-z0-9._-]+$/;
const GIT_OWN = [".gitignore", ".gitattributes", ".gitmodules"];

// Says why a file cannot have this name, or null when it can.
export function pathProblem(path: string, files: Record<string, unknown>, index: Record<string, unknown>): { code: ErrCode; note: string } | null {
  const bad = (note: string) => ({ code: "sim.bad-path" as const, note });
  if (!path) return bad("A file needs a name.");
  if (path.startsWith("-")) return bad("A file name cannot start with a dash here.");
  const parts = path.split("/");
  for (const part of parts) {
    if (part === ".git") return bad("The .git folder belongs to git. Files cannot go there.");
    if (GIT_OWN.includes(part)) return bad(`The simulator does not read ${part} files yet.`);
    if (!PART.test(part) || part === "." || part === "..") {
      return bad("A file name here can only use letters, digits, dot, dash and underscore, with / between folders.");
    }
  }
  // A plain object already answers to these names, so a file cannot use them.
  if (path in Object.prototype) return bad(`"${path}" is a name this simulator cannot use for a file. Pick another name.`);
  const known = [...Object.keys(files), ...Object.keys(index)];
  if (known.some((k) => k.startsWith(path + "/"))) return { code: "sim.path-is-folder", note: `"${path}" is a folder, so it cannot be a file.` };
  for (let i = 1; i < parts.length; i++) {
    const parent = parts.slice(0, i).join("/");
    if (known.includes(parent)) return { code: "sim.path-is-folder", note: `"${parent}" is a file, so nothing can go inside it.` };
  }
  return null;
}

// Files here always end with a newline and never have Windows line ends or control characters.
export function cleanText(text: string): string {
  const clean = text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
  return clean && !clean.endsWith("\n") ? clean + "\n" : clean;
}

const linesOf = (text: string) => (text ? text.slice(0, -1).split("\n") : []);

// How many lines differ, counted without caring about order.
function changedLines(before: string, after: string): number {
  const left = new Map<string, number>();
  for (const l of linesOf(before)) left.set(l, (left.get(l) ?? 0) + 1);
  let added = 0;
  for (const l of linesOf(after)) {
    const n = left.get(l) ?? 0;
    if (n) left.set(l, n - 1); else added++;
  }
  let removed = 0;
  for (const n of left.values()) removed += n;
  return Math.max(added, removed);
}

// The learner's own edit: sets the whole text of one file, or deletes it when text is null.
export function editFile(ctx: Ctx, path: string, text: string | null): void {
  const { files, index } = ctx.work;
  const exists = Object.hasOwn(files, path);
  if (text === null) {
    if (!exists) fail("sim.no-such-file", 2, `There is no file called ${path}.`);
    delete files[path];
    ctx.note(`You deleted ${path}`);
    return;
  }
  if (!exists) {
    const problem = pathProblem(path, files, index);
    if (problem) fail(problem.code, 2, problem.note);
    if (Object.keys(files).length >= MAX_FILES) fail("sim.too-many-files", 2, `This simulator keeps a project under ${MAX_FILES} files.`);
  }
  const clean = cleanText(text);
  if (clean.length > MAX_CHARS || linesOf(clean).length > MAX_LINES) fail("sim.file-too-big", 2, `This simulator keeps files under ${MAX_LINES} lines.`);
  if (!exists) { files[path] = clean; ctx.note(`You made a new file: ${path}`); return; }
  if (files[path] === clean) { ctx.note(`${path} did not change`); return; }
  const n = Math.max(1, changedLines(files[path], clean));
  files[path] = clean;
  ctx.note(`You edited ${path}: ${n} ${n === 1 ? "line" : "lines"} changed`);
}
