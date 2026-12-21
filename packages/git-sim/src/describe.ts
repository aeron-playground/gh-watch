import { exec, parseLine, type Event, type Result } from "./cli.ts";
import { laptopOf, slugOf } from "./places.ts";
import { headBranch, short } from "./refs.ts";
import { SHELL_COMMANDS } from "./shell.ts";
import { LAPTOP, snapshot, type World } from "./world.ts";

const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;
const shortRef = (r: string) => r.replace(/^refs\/(heads|remotes)\//, "");
const REASON = { "non-fast-forward": "your branch does not hold what is there now", "fetch-first": "it has commits you have not fetched yet",
  stale: "it changed since you last fetched", "no-rights": "you cannot push to someone else's project" } as const;

// The sentence for what the line did on the copy: the first rule that matches wins.
function sentence(w: World, words: string[], r: Result): string {
  const ev = <T extends Event["type"]>(t: T) => r.events.filter((e): e is Extract<Event, { type: T }> => e.type === t);
  const touched = (t: string) => r.events.find((e): e is Extract<Event, { paths: string[] }> => e.type === t); // files, staged, unstaged, conflict
  const laptop = laptopOf(w), branch = laptop ? headBranch(laptop) : null;
  const rejected = ev("rejected")[0];
  if (rejected) return `GitHub would refuse this push: ${REASON[rejected.reason]}.`;
  const conflict = touched("conflict");
  if (conflict) return `Stops at a conflict in ${conflict.paths.join(", ")}.`;
  if (r.code !== 0) {
    const lines = r.lines.slice(r.at?.line ?? 0).map((l) => ({ kind: l.kind, text: l.spans.map((s) => s.text).join("") })); // the failing part's lines
    if (r.err?.startsWith("sim.")) return lines.find((l) => l.kind === "note")?.text ?? "The simulator cannot run this.";
    const first = (lines.find((l) => l.kind === "err") ?? lines[0])?.text.replace(/^(fatal|error): /, "") ?? "";
    const who = r.err?.startsWith("gh.") ? "gh" : r.err?.startsWith("shell.") ? "The shell" : "Git";
    return `${who} would stop here: ${first.charAt(0).toUpperCase()}${first.slice(1)}${/[.!?]$/.test(first) ? "" : "."}`;
  }
  const place = ev("place")[0];
  if (place) return place.how === "fork" ? `Makes your fork ${place.repo} on GitHub.` : `Copies ${slugOf(laptop?.remotes?.origin ?? "") ?? "the project"} to your laptop in the folder lumen.`;
  const pr = ev("pr")[0], it = pr && w.github.prs.find((p) => p.number === pr.number);
  if (pr && it && pr.change === "opened") return `Opens pull request #${pr.number} from ${it.head.repo.split("/")[0]}:${it.head.branch} into ${it.base.branch}.`;
  if (pr && pr.change === "merged") return `Merges pull request #${pr.number}.`;
  if (pr && pr.change === "closed") return `Closes pull request #${pr.number}.`;
  const copy = ev("copy")[0];
  if (copy && laptop) { // onto: the label at the new commits' base, other than the branch being moved
    const base = w.objects[copy.pairs[0][1]];
    const at = base && base.type === "commit" ? base.parents[0] : undefined;
    const label = Object.keys(laptop.refs).find((k) => laptop.refs[k] === at && k !== laptop.head && !k.endsWith("/HEAD"));
    return `Copies your ${n(copy.pairs.length, "commit")} onto ${label ? shortRef(label) : branch ?? "HEAD"}.`;
  }
  const sent = ev("transfer");
  if (sent.length) {
    const t = sent[0], k = sent.filter((x) => x.to === t.to).reduce((s, x) => s + x.ids.length, 0);
    if (t.to === LAPTOP) return `Brings ${n(k, "new commit")} from ${t.from}.`;
    return t.from === LAPTOP ? `Sends ${n(k, "commit")} to ${t.to}.` : `Copies ${n(k, "commit")} from ${t.from} to ${t.to} on GitHub.`;
  }
  const merge = ev("merge")[0], arg = words.slice(2).find((x) => !x.startsWith("-"));
  if (merge && merge.fast) return `Moves ${branch ?? "HEAD"} forward to ${arg ?? short(w.objects, merge.id)}.`;
  if (merge) return `Joins ${arg ?? short(w.objects, merge.id)} into ${branch ?? "HEAD"} with a merge commit.`;
  if (ev("commit").some((e) => e.repo === LAPTOP)) return `Makes a new commit on ${branch ?? "a detached HEAD"}.`;
  const head = ev("head").find((e) => e.repo === LAPTOP);
  if (head) return `Switches to ${head.to.startsWith("refs/heads/") ? shortRef(head.to) : `commit ${short(w.objects, head.to)}`}.`;
  for (const e of ev("ref")) {
    if (!e.name.startsWith("refs/heads/")) continue; // labels move on a fetch, which has its own sentence
    const where = e.repo === LAPTOP ? "" : ` on ${e.repo}`;
    if (!e.to) return `Deletes the branch ${shortRef(e.name)}${where}.`;
    if (!e.from) return `Makes the branch ${shortRef(e.name)}${where}.`;
    if (e.repo === LAPTOP) return `Moves ${shortRef(e.name)} to commit ${short(w.objects, e.to)}.`;
  }
  if ((words[1] === "fetch" || words[1] === "pull") && laptop) {
    const remote = words.slice(2).find((x) => !x.startsWith("-")) ?? (branch && laptop.track && Object.hasOwn(laptop.track, branch) ? laptop.track[branch].remote : null) ?? "origin";
    const slug = laptop.remotes && Object.hasOwn(laptop.remotes, remote) ? slugOf(laptop.remotes[remote]) : null;
    if (slug && !touched("files")) return `Brings nothing new from ${slug}.`;
  }
  const staged = touched("staged"), unstaged = touched("unstaged");
  if (staged) return `Stages ${n(staged.paths.length, "file")}.`;
  if (unstaged) return `Unstages ${n(unstaged.paths.length, "file")}.`;
  const files = touched("files");
  if (files) return `Changes ${n(files.paths.length, "file")} in your folder.`;
  const cwd = ev("cwd")[0];
  if (cwd) return `Moves into ${cwd.to.split("/").pop()}.`;
  return "Changes nothing. It only shows information.";
}

// What a line would do here, in one sentence, without doing it. Null for a line that is not a command yet.
export function describe(w: World, line: string): string | null {
  const parsed = parseLine(line);
  if ("err" in parsed || !parsed.parts.length) return null;
  for (const { words } of parsed.parts) {
    const p = words[0];
    if (!(p === "git" || p === "gh" || Object.hasOwn(SHELL_COMMANDS, p))) return null;
    if ((p === "git" || p === "gh") && words.length === 1) return null;
  }
  // The copy shares the store: objects never change once written, so new ones only go in the copy's own object.
  const copy: World = { ...JSON.parse(snapshot(w)), objects: { ...w.objects } };
  const r = exec(copy, line);
  const words = parsed.parts.find((p) => p.words[0] === "git" || p.words[0] === "gh")?.words ?? parsed.parts[0].words;
  return sentence(copy, words, r);
}
