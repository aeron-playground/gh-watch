import { exec, parseLine, type Event, type Line, type Result } from "./cli.ts";
import { complete } from "./complete.ts";
import { sideOf } from "./git/add.ts";
import { hintFor, marked } from "./hints.ts";
import { blobText, filesAt } from "./objects.ts";
import { laptopOf, slugOf } from "./places.ts";
import { headBranch, headId, short } from "./refs.ts";
import { between, isAncestor } from "./revs.ts";
import { SHELL_COMMANDS } from "./shell.ts";
import { count as n, shortLabel, trackOf } from "./track.ts";
import { own } from "./trees.ts";
import { HOME, LAPTOP, snapshot, type World } from "./world.ts";

const REASON = { "non-fast-forward": "your branch lacks what is there", "fetch-first": "it has commits you did not fetch",
  stale: "it changed since your last fetch", "no-rights": "the project is someone else's" };
const STAY = " Your files stay as they are.";
const OP = { abort: "Gives up", done: "Finishes", start: "Starts", quit: "Forgets" };
const only = (a: object = {}, b: object = {}) => Object.keys(a).find((k) => !Object.hasOwn(b, k)); // the first name that only a has
const paths = (r: Result, t: "files" | "staged" | "unstaged" | "conflict"): string[] => r.events.flatMap((e) => (e.type === t ? (e as { paths: string[] }).paths : []));
const all = (r: Result) => <T extends Event["type"]>(t: T) => r.events.filter((e): e is Extract<Event, { type: T }> => e.type === t);

// All that a command can change, as text. The names are in order, because a command may write the same index in another order.
function text(w: World): string {
  const s: World = JSON.parse(snapshot(w)), work = laptopOf(s)?.work;
  s.clock = 0; // the clock and the reflog move without being an effect
  if (work) work.reflog = [];
  return JSON.stringify(s, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
}

// What a command changed, from the world before it and the world after it.
function did(was: World, w: World, words: string[], r: Result): string {
  const ev = all(r), sub = words[1], a = laptopOf(was), b = laptopOf(w);
  const place = ev("place")[0];
  if (place) return place.how === "fork" ? `Makes your fork ${place.repo} on GitHub.` : `Copies ${slugOf(b!.remotes!.origin)} to your laptop in the folder lumen.`;
  const pr = ev("pr")[0], it = pr && w.github.prs.find((p) => p.number === pr.number);
  if (it && pr.change === "opened") return `Opens pull request #${pr.number} from ${it.head.repo.split("/")[0]}:${it.head.branch} into ${it.base.branch}.`;
  if (it && /^(merg|clos)ed$/.test(pr.change)) {
    const does = `${pr.change === "merged" ? "Merges" : "Closes"} pull request #${pr.number}.`;
    return sub === "pr" ? does : `${did(was, w, words, { ...r, events: r.events.filter((e) => e !== pr) })} That ${does.toLowerCase()}`; // a push can do it too
  }
  const over = ev("ref").find((e) => e.repo !== LAPTOP && e.from && e.to && !isAncestor(w.objects, e.from, e.to));
  if (over) return `Replaces ${shortLabel(over.name)} on ${over.repo} with ${words[0] === "git" ? "your" : "the original's"} version.`;
  const sent = ev("transfer"), t = sent[0], k = sent.reduce((s, x) => s + x.ids.length, 0);
  if (t && t.to !== LAPTOP) return t.from === LAPTOP ? `Sends ${n(k, "commit")} to ${t.to}.` : `Copies ${n(k, "commit")} from ${t.from} to ${t.to} on GitHub.`;
  const brings = t ? `Brings ${n(k, "new commit")}` : "", from = brings && `${brings}${sent.every((x) => x.from === t.from) ? ` from ${t.from}` : ""}.`;
  const cwd = ev("cwd")[0];
  if (cwd) return `Moves to ${cwd.to === HOME ? "your home folder" : `the folder ${cwd.to.split("/").pop()}`}.`;
  if (!a?.work || !b?.work) return from;

  const branch = headBranch(b), here = branch ?? "HEAD", changed = paths(r, "files"), head = filesAt(w.objects, headId(a));
  const work = a.work, now = b.work.files;
  // The name at a commit, other than the branch that moves. The typed one first.
  const nameOf = (id: string) => { const all = Object.keys(b.refs).filter((x) => b.refs[x] === id && x !== b.head && !x.endsWith("/HEAD")).map(shortLabel); return all.find((x) => words.includes(x)) ?? all[0] ?? `commit ${short(w.objects, id)}`; };
  // Files that lose words no commit has. Git's marker lines and a whole side of a conflict are not your words.
  const side = sideOf(words), torn = side ? changed.filter((p) => !own(work.index, p)?.id) : [];
  const known = (p: string, had = "") => marked(had) || Object.values(work.index[p]).some((id) => blobText(w.objects, id) === had);
  const lost = /^(reset|restore|checkout)$/.test(sub) ? changed.filter((p) => { const id = own(head, p), had = own(work.files, p); return had !== undefined && !(torn.includes(p) && known(p, had)) && (!id || blobText(w.objects, id) !== had); }) : [];

  const main = (): string => {
    if (words[2] === "--abort") return `Gives up the ${sub}.${r.lines.length ? "" : " Your branch goes back to how it was."}`; // it prints only when you moved the branch yourself
    if (words[2] === "--skip") return "Leaves this commit out and goes on.";
    const stash = ev("stash")[0];
    if (stash) return stash.dir === "save" ? "Puts your changes aside in the stash." : "Brings your changes back from the stash.";
    if (work.stash.length > b.work!.stash.length) return "Throws away one set of saved changes.";
    const copy = ev("copy")[0];
    if (copy && sub === "commit" && words.includes("--amend")) return `Replaces the last commit on ${here} with a new one.`;
    if (copy && /^(rebase|pull)$/.test(sub)) {
      const base = w.objects[copy.pairs[0][1]];
      return `Copies your ${n(copy.pairs.length, "commit")} onto ${nameOf(base.type === "commit" ? base.parents[0] : "")}.`;
    }
    if (copy) return `Copies ${n(copy.pairs.length, "commit")} onto ${here}.`;
    const merge = ev("merge")[0];
    if (merge) {
      const other = nameOf(merge.id);
      return merge.fast ? `Moves ${here} forward to ${other}.` : `Joins ${other} into ${here} with a merge commit.`;
    }
    const made = ev("commit").filter((e) => e.repo === LAPTOP).length;
    if (made) return `Makes ${made > 1 ? n(made, "new commit") : "a new commit"} on ${branch ?? "a detached HEAD"}.`;
    const oldRemote = only(a.remotes, b.remotes), newRemote = only(b.remotes, a.remotes);
    if (oldRemote) return newRemote ? `Renames the remote ${oldRemote} to ${newRemote}.` : `Forgets the remote ${oldRemote} and its labels.`;
    if (newRemote) return `Saves this address under the name ${newRemote}.`;
    const refs = ev("ref").filter((e) => e.name.startsWith("refs/heads/")), gone = refs.find((e) => !e.to), fresh = refs.find((e) => !e.from);
    if (gone && refs[1] && gone.repo === LAPTOP) return `Renames the branch ${shortLabel(gone.name)} to ${shortLabel(refs.find((e) => e.to)!.name)}.`;
    const to = ev("head").find((e) => e.repo === LAPTOP)?.to;
    if (to && sub !== "reset") return to === fresh?.name ? `Makes the branch ${shortLabel(to)} and switches to it.` : `Switches to ${to.startsWith("refs/") ? shortLabel(to) : `commit ${short(w.objects, to)}`}.`;
    const ref = refs[0] ?? (to && { repo: LAPTOP, name: here, from: headId(a), to }); // a reset on no branch moves HEAD itself
    if (ref) {
      const name = shortLabel(ref.name) + (ref.repo === LAPTOP ? "" : ` on ${ref.repo}`), off = ref.to && ref.from && between(w.objects, ref.to, ref.from).length;
      if (sub === "reset" && off && isAncestor(w.objects, ref.to!, ref.from!)) return `Takes ${n(off, "commit")} off ${name}.${lost.length ? "" : changed.length ? " Your files go back too." : STAY}`;
      return !ref.to ? `Deletes the branch ${name}.` : ref.from ? `Moves ${name} to commit ${short(w.objects, ref.to)}.` : `Makes the branch ${name}.`;
    }
    for (const x of Object.keys({ ...a.track, ...b.track })) {
      const l = trackOf(b, x)?.label;
      if (l !== trackOf(a, x)?.label) return `Makes ${x} follow ${l ? shortLabel(l) : "nothing"}.`;
    }
    const op = ev("op").at(-1), kind = op?.kind ?? (!work.op && b.work!.op?.kind);
    if (kind) return `${OP[op?.state ?? "start"]} the ${kind}.${op?.state === "quit" ? STAY : ""}`;
    const label = ev("ref")[0];
    if (label) return brings ? "" : `${!label.to ? "Removes" : label.from ? "Moves" : "Makes"} your label ${shortLabel(label.name)}.`;
    const put = torn.filter((p) => own(now, p) !== undefined), yours = work.op?.kind === "rebase" ? "theirs" : "ours"; // a rebase copies your commit, so --theirs is you
    if (put.length) return `Puts ${side === yours ? "your" : "the other"} version in ${put[1] ? n(put.length, "file") : put[0]}.`;
    if (lost.length) return "";
    const solved = Object.keys(work.index).filter((p) => { const e = own(b.work!.index, p); return !work.index[p].id && (!e || e.id); }).length;
    const staged = paths(r, "staged").length, unstaged = paths(r, "unstaged").length;
    const verb = changed.every((p) => own(now, p) === undefined) ? "Deletes" : changed.some((p) => own(work.files, p) !== undefined) ? "Changes" : words[0] === "git" ? "Brings back" : "Makes";
    const list = solved ? `Marks ${n(solved, "file")} as solved.` : staged ? `Stages ${n(staged, "file")}.` : unstaged ? `Unstages ${n(unstaged, "file")}.` : "";
    if (changed.length) return `${verb} ${n(changed.length, "file")} in your folder. ${list}`.trim();
    if (list) return list;
    const dir = b.work!.dirs.find((d) => !work.dirs.includes(d));
    if (words[0] === "rm") return `Deletes the folder ${words.at(-1)}.`;
    if (dir) return `Makes the folder ${dir}.`;
    return r.code || !b.work!.op ? "" : `Forgets the commit that stopped. The ${b.work!.op.kind} still waits.`; // a stop inside a stopped command only moves git's own list
  };
  const then = main(); // the row on the page is short, so the news that matters most comes first
  return [lost.length ? `Throws away your changes in ${n(lost.length, "file")}.` : "", then && brings ? `${brings}.` : from, then].filter(Boolean).join(" ");
}

const first = (l: Line): string => { const t = l.spans.map((s) => s.text).join(""); return /^.*?[.?](?= |$)/.exec(t)?.[0] ?? t; }; // the first sentence of a line
// Why a command stops. The hint says it in plainer words than git's own.
function why(w: World, line: string, r: Result): string {
  const rejected = all(r)("rejected")[0], conflict = paths(r, "conflict");
  if (rejected) return `GitHub would refuse this push: ${REASON[rejected.reason]}.`;
  if (conflict.length) return `Stops at a conflict in ${conflict.join(", ")}.`;
  if (r.err!.startsWith("sim.")) return first(r.lines[0]);
  const who = r.err!.startsWith("gh.") ? "gh" : r.err!.startsWith("shell.") ? "The shell" : "Git";
  return `${who} would stop: ${first(hintFor(w, line, r)!)}`;
}

// The sentence for a command that worked and changed nothing.
function nothing(w: World, words: string[], r: Result): string {
  if (words[0] === "clear") return "Clears the screen.";
  if (words[0] !== "git" || !/^(fetch|pull)$/.test(words[1])) return `Changes nothing.${r.lines.length > 1 ? " It only shows information." : ""}`;
  const laptop = laptopOf(w)!, branch = headBranch(laptop);
  const remote = words.slice(2).find((x) => !x.startsWith("-")) ?? (branch && trackOf(laptop, branch)?.remote) ?? "origin";
  const slug = !words.includes("--all") && slugOf(own(laptop.remotes ?? {}, remote) ?? "");
  return `Brings nothing new${slug ? ` from ${slug}` : ""}.`;
}

// What a line would do here, in plain words, without doing it. Null for a line that is not a command yet.
export function describe(w: World, line: string): string | null {
  const parsed = parseLine(line);
  if ("err" in parsed || !parsed.parts.length || parsed.parts.length > 9) return null; // each part is run, so a line of hundreds would be slow
  const { parts, ends } = parsed;
  if (parts.some(({ words: [p, sub] }) => (p === "git" || p === "gh" ? !sub : !Object.hasOwn(SHELL_COMMANDS, p)))) return null;
  // Shares the store: objects never change once written, so new ones go in the copy's own object.
  const copy: World = { ...JSON.parse(snapshot(w)), objects: { ...w.objects } };
  const said = new Set<string>();
  let ok = true;
  for (let i = 0; i < parts.length; i++) {
    if (i && parts[i - 1].then === "&&" && !ok) continue;
    const { words } = parts[i], was: World = i ? { ...JSON.parse(snapshot(copy)), objects: copy.objects } : w;
    if (i) copy.clock -= 60; // the clock moves once for the whole line
    const part = line.slice(i ? ends[i - 1] : 0, ends[i]).replace(/^[\s;&]+/, ""), r = exec(copy, part);
    ok = r.code === 0;
    if (!ok && i === parts.length - 1) { // a half-typed word would fail, and that is no news
      const { start, options } = complete(copy, line);
      if (/unknown(-command)?$/.test(r.err!) || (options.length && !options.includes(line.slice(start)))) return null;
    }
    if (r.err?.startsWith("sim.")) return why(copy, part, r); // a limit undoes the whole line
    // An event is a change, apart from these. Comparing everything is slow, so it is only for the rest.
    const same = r.events.every((e) => /^(rejected|clear|stash)$/.test(e.type)) && text(was) === text(copy);
    if (!same && !r.events.some((e) => e.type === "conflict")) said.add(did(was, copy, words, r));
    if (!ok) said.add(why(copy, part, r)); else if (same) said.add(nothing(copy, words, r));
  }
  const news = [...said].filter((s) => s && !s.startsWith("Changes nothing"));
  return news.length ? news.join(" ") : [...said][0];
}
