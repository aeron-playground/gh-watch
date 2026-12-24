// The lesson page's pieces as HTML text. The server and the app both draw with it.
import { blobText, diffLines, filesAt, slugOf, splitLines, type PrView, type RepoView, type View } from "@gh-watch/git-sim/start";
import type { Now, Step } from "./lesson.ts";
import { ROOMY, TIGHT, boardPlan, edge, keyOf, tagsOf, type Picture, type Tag } from "./graph.ts";
import { finishLine, inConflict, isStaged, waits } from "./state.ts";
import { named, now, offPath, stepOf, type Play } from "./runner.ts";

export type Place = RepoView["place"];
export const PLACES: Place[] = ["original", "fork", "laptop"];

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (text: string): string => text.replace(/[&<>"']/g, (c) => ESCAPES[c]);
export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
const short = (id: string): string => id.slice(0, 7);
// The lesson's own words. Only the branch name in them comes from the learner.
const tell = (text: string, branch: string): string => named(text, esc(branch));

const svg = (d: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
export const ICON = {
  cloud: svg("M7 18a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 9.5a4.25 4.25 0 0 1 .5 8.5z"),
  laptop: svg("M5 6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5V15H5zM3 18.5h18"),
  hand: svg("M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0-.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L4 14.5a1.6 1.6 0 0 1 2.5-2L9 15"),
  check: svg("M5 12.5l4.5 4.5L19 7.5"),
};

/* The board */

const LANES: Record<Place, { icon: string; where: string; name: string; sub: string; empty: [string, string] }> = {
  original: { icon: ICON.cloud, where: "On GitHub", name: "lumen-dev/<wbr>lumen", sub: "The original project", empty: ["", ""] },
  fork: { icon: ICON.cloud, where: "On GitHub", name: "you/<wbr>lumen", sub: 'Your fork<span class="more">: your own copy</span>', empty: ["Your fork goes here", "You don't have one yet"] },
  laptop: { icon: ICON.laptop, where: "On your computer", name: "Your laptop", sub: "The folder ~/lumen", empty: ["Your laptop", "Nothing cloned yet"] },
};
const LEGEND = '<div class="legend"><span><i></i>someone else\'s commit</span><span><i class="y"></i>your commit</span>' +
  '<span><i class="m"></i>a merge</span><span><i class="g"></i>your next commit</span></div>';

// The block left of a place's graph: what it is, and what the laptop calls it.
export function whoHTML(n: Now, place: Place): string {
  const { icon, where, name, sub } = LANES[place], remotes = n.w.repos.laptop?.remotes ?? {};
  const slug = n.v.repos.find((r) => r.place === place)?.name;
  const nick = place === "laptop" ? undefined : Object.keys(remotes).find((r) => slugOf(remotes[r]) === slug);
  return `<span class="where">${icon}${where}</span><b>${name}</b><small>${sub}</small>` +
    (nick ? `<span class="nick"><small>Your laptop calls it</small><code>${esc(nick)}</code></span>` : "") + (place === "laptop" ? LEGEND : "");
}

// What a screen reader says. The same commit can be in three places, so its name says which one.
const AT: Record<Place, string> = { original: "in the original project", fork: "in your fork", laptop: "on your laptop" };
const HEADING: Record<Place, string> = { original: "The original project: lumen-dev/lumen", fork: "Your fork: you/lumen", laptop: "Your laptop" };

type Commit = RepoView["commits"][number];
export function dotHTML(c: Commit, place: Place, live: boolean): string {
  const cls = `commit${c.mine ? " you" : ""}${c.parents.length > 1 ? " merge" : ""}${live ? "" : " old"}`;
  return `<button type="button" tabindex="-1" class="${cls}" data-id="${c.id}" data-tip="${esc(c.subject)}" data-by="${c.mine ? "you" : esc(c.by)}"` +
    `${place === "laptop" ? ` data-drag="commit:${c.id}"` : ""} aria-label="Commit ${short(c.id)}: ${esc(c.subject)}, ${AT[place]}"><span>${short(c.id)}</span></button>`;
}

function tagTip(t: Tag, place: Place): string {
  if (t.kind === "head") return "HEAD: you are here, on a commit and not on a branch";
  if (place !== "laptop") return `${t.name}: a branch on GitHub`;
  if (t.here) return `HEAD: you are here, on the branch ${t.name}`;
  if (t.kind === "local") return `${t.name}: a branch on your laptop. Click it, or drag it.`;
  return `${t.name}: what your laptop remembers about this branch on GitHub. Fetch and push update it.`; // tips.ts adds whose branch it is
}
export function tagHTML(t: Tag, place: Place): string {
  const remote = t.kind === "remote" ? (t.name.startsWith("origin/") ? " r-origin" : " r-upstream") : "";
  const drag = t.kind === "head" || place === "original" ? "" : ` data-drag="ref:${place}:${esc(t.name)}"`;
  return `<button type="button" tabindex="-1" class="tag${remote}${t.kind === "head" ? " det" : t.here ? " head" : ""}" data-key="${esc(keyOf(t))}" data-name="${esc(t.name)}"` +
    ` data-dot="${t.id}" data-tip="${esc(tagTip(t, place))}"${drag} aria-label="${t.here && t.kind !== "head" ? "HEAD " : ""}${esc(t.name)}, ${t.kind === "local" ? "a branch " : ""}${AT[place]}">${t.here && t.kind !== "head" ? "<i>HEAD</i>" : ""}<span>${esc(t.name)}</span></button>`;
}

// A place's inside. graph is the drawn commits, and side is what sits under them.
export function laneHTML(n: Now, place: Place, graph: string, side: string): string {
  const [title, text] = LANES[place].empty, head = `<h2 class="unseen">${HEADING[place]}</h2>`;
  if (!n.v.repos.some((r) => r.place === place)) return `${head}<b>${title}</b><small>${text}</small>`;
  const drag = place === "laptop" ? "" : ` data-drag="repo:${place}" tabindex="0" role="button"`;
  return `${head}<div class="who"${drag}>${whoHTML(n, place)}</div><div class="panel"><div class="gscroll">${graph}</div><aside class="side"${side ? "" : " hidden"}>${side}</aside></div>`;
}

const guess = (t: Tag): number => Math.min(230, 7.2 * t.name.length + 20 + (t.here ? 40 : 0)); // before the page can measure a label

function graphHTML(r: RepoView, pic: Picture, cls: string): string {
  const pos = (p: { x: number; y: number }) => ` style="left:${Math.round(p.x)}px;top:${Math.round(p.y)}px"`;
  const put = (html: string, p: { x: number; y: number }) => html.replace(" class=", `${pos(p)} class=`);
  const lines = r.commits.flatMap((c) => c.parents.map((p, i) => [pic.dots.get(p), pic.dots.get(c.id), i > 0] as const))
    .map(([a, b, late]) => (a && b ? `<path class="e" d="${edge(a, b, pic.gap, late)}"/>` : "")).join("");
  return `<div class="ginner ${cls}" style="width:${pic.width}px;height:${pic.height}px"><svg aria-hidden="true"><path class="stem" d="${pic.stem}"/>${lines}</svg>` +
    r.commits.filter((c) => pic.dots.has(c.id)).map((c) => put(dotHTML(c, r.place, c.live), pic.dots.get(c.id)!)).join("") +
    tagsOf(r).map((t) => put(tagHTML(t, r.place), pic.tags.get(keyOf(t))!)).join("") + "</div>";
}

// The board before any script runs, for both window heights. The styles show one of them.
// It is only a picture: the app draws it again, with all that drags, menus and tooltips need.
export function firstBoard(n: Now): string {
  const plans = ([["roomy", ROOMY], ["snug", TIGHT]] as const).map(([cls, sizes]) => [cls, boardPlan(n.v, { keep: new Set(), room: 860, sizes, wide: guess })] as const);
  return PLACES.map((place) => {
    const r = n.v.repos.find((x) => x.place === place);
    const graph = r ? plans.map(([cls, all]) => graphHTML(r, all.get(place)!, cls)).join("") : "";
    const side = place === "original" ? prCard(n) : place === "laptop" && r ? filesPanel(n, "README.md") : "";
    return `<section class="lane ${place}${r ? "" : " empty"}" id="${place}" data-drop="place:${place}" aria-label="${LANES[place].name.replace("<wbr>", "")}">${laneHTML(n, place, graph, side).replace(/ data-[a-z]+="[^"]*"/g, "")}</section>`;
  }).join("");
}

/* The pull request */

const STATE: Record<PrView["state"], string> = { open: "Open", merged: "Merged", closed: "Closed" };
export const shownPr = (v: View): PrView | undefined => v.prs.find((p) => p.state === "open") ?? v.prs.at(-1);
export function prCard(n: Now): string {
  const p = shownPr(n.v), last = p?.reviews.at(-1);
  if (!p) return "";
  const say = last ? `${n.w.people[last.by]?.name ?? last.by}: ${last.text}` : "";
  return `<div class="pr"><div class="info"><div class="top"><span class="st ${p.state}">${STATE[p.state]}</span>${p.state === "open" && !p.mergeable ? '<span class="st torn" data-tip="GitHub cannot merge this alone. The branch and main changed the same lines.">Conflicts</span>' : ""}<b data-tip="${esc(p.title)}">${esc(p.title)}</b><span class="num">Pull request #${p.number}</span></div>` +
    `<small>From <code>${esc(p.head)}</code> into <code>${esc(p.base)}</code>, <span class="count">${plural(p.commits.length, "commit")}</span></small></div>${say ? `<p class="say">${esc(say)}</p>` : ""}</div>`;
}

/* The files */

type FileState = RepoView["files"][number];

export function badge(r: RepoView, f: FileState): string {
  if (inConflict(f)) return "conflict";
  if (f.x === "D" || f.y === "D") return "deleted";
  if (f.x === "?" || f.x === "A") return "new";
  return f.y !== " " ? "changed" : f.x !== " " ? "staged" : "";
}

// The numbers of the lines that are new or changed.
export function marks(before: string | null, now: string): Set<number> {
  const out = new Set<number>();
  for (const e of diffLines(before === null ? [] : splitLines(before), splitLines(now))) for (let i = e.b; i < e.b + e.bn; i++) out.add(i);
  return out;
}

// The open file's lines, with the changed ones marked, and the step's typo as a button.
function docHTML(n: Now, r: RepoView, path: string, fix?: Step["edit"]): string {
  const text = n.w.repos.laptop.work!.files[path], old = filesAt(n.w.objects, r.head.id)[path];
  if (text === undefined) return "<div>There are no files here.</div>";
  if (text === "") return "<div>This file is empty.</div>";
  const lines = splitLines(text), fresh = marks(old ? blobText(n.w.objects, old) : null, text);
  const typo = fix?.path === path ? lines.findIndex((l) => l.includes(fix.from)) : -1;
  return lines.map((l, i) => {
    let html = esc(l) || "&nbsp;";
    if (i === typo) html = html.replace(esc(fix!.from), `<button type="button" data-a="fix" data-tip="A typo. Click it to fix it.">${esc(fix!.from)}</button>`);
    return `<div${fresh.has(i) ? ' class="fresh"' : ""} data-line="${i}">${html}</div>`;
  }).join("");
}

// conflict: draws a file with conflicts, once that part of the page is here.
export function filesPanel(n: Now, open: string, fix?: Step["edit"], conflict?: (n: Now, text: string) => string | null): string {
  const r = n.v.repos.find((x) => x.place === "laptop"), files = n.w.repos.laptop?.work?.files;
  if (!r || !files) return "";
  const path = Object.hasOwn(files, open) ? open : Object.hasOwn(files, "README.md") ? "README.md" : (Object.keys(files).sort()[0] ?? "");
  const tab = (f: FileState) => {
    const state = badge(r, f), cut = f.path.lastIndexOf("/") + 1;
    return `<button type="button" data-file="${esc(f.path)}" aria-pressed="${f.path === path}" data-tip="${esc(f.path)}"${Object.hasOwn(files, f.path) ? "" : " disabled"}>` +
      `<span>${esc(f.path.slice(cut))}</span>${state ? ` <i class="${state}">${state}</i>` : ""}</button>`;
  };
  const chip = (kind: string) => (f: FileState) => `<button type="button" class="chip${kind === "staged" ? " st" : ""}${inConflict(f) ? " torn" : ""}" data-drag="${kind}:${esc(f.path)}" data-tip="${esc(f.path)}">${esc(f.path.slice(f.path.lastIndexOf("/") + 1))}</button>`;
  return `<div class="files"><div class="file"><div class="tabs">${r.files.map(tab).join("")}</div>${path ? `<button type="button" class="pen" data-edit="${esc(path)}">Edit</button>` : ""}<div class="doc" tabindex="0" aria-label="${esc(path)}">${conflict?.(n, files[path] ?? "") ?? docHTML(n, r, path, fix)}</div></div>` +
    `<div class="zone" data-drop="changed">${r.stash ? `<button type="button" class="chip shelf" data-cmd="git stash pop" data-tip="Changes you put aside${r.stash > 1 ? ` ${r.stash} times. git stash pop brings back the newest` : ". git stash pop brings them back"}.">Stash (${r.stash})</button>` : ""}<small>Changed</small>${r.files.filter((f) => waits(f)).map(chip("file")).join("")}</div>` +
    `<div class="zone staged" data-drop="staged"><small>Staged</small>${r.files.filter((f) => isStaged(f)).map(chip("staged")).join("")}</div></div>`;
}

/* The status line and the banner */

export function statusLine(v: View): string {
  const r = v.repos.find((x) => x.place === "laptop");
  if (!r) return "";
  const { branch, id } = r.head, t = r.labels.find((l) => l.kind === "local" && l.name === branch)?.track;
  const where = branch === undefined ? `on commit <code>${short(id)}</code>, not on a branch` : `<b data-tip="${esc(branch)}">${esc(branch)}</b>`;
  const up = t && `<code>${esc(t.upstream)}</code>`;
  const link = branch === undefined ? "" : !t ? ", not linked to a branch on GitHub" : t.gone ? ", its branch on GitHub is gone"
    : `, ${t.ahead && t.behind ? `${t.ahead} ahead of and ${t.behind} behind` : t.ahead ? `${t.ahead} ahead of` : t.behind ? `${t.behind} behind` : "up to date with"} ${up}`;
  const count = (test: (f: FileState) => boolean, word: string) => { const n = r.files.filter(test).length; return n ? [`${plural(n, "file")} ${word}`] : []; };
  const files = [...count((f) => inConflict(f), "in conflict"), ...count((f) => isStaged(f), "staged"), ...count((f) => waits(f) && !inConflict(f), "changed")];
  return `<span>${where}${link}, ${files.join(", ") || "nothing changed"}</span>`;
}

const wayOut = (command: string, tip = ""): string => `<button type="button" data-run="${esc(command)}"${tip ? ` data-tip="${tip}"` : ""}>${esc(command)}</button>`;
// What is half done, and the ways out of it. Empty when all is well.
export function banner(n: Now): string {
  const r = n.v.repos.find((x) => x.place === "laptop");
  if (!r) return "";
  if (r.op) {
    const { kind, paths } = r.op, go = finishLine(kind);
    const text = paths.length ? `${paths.map((p) => `<code>${esc(p)}</code>`).join(", ")} was changed in two ways. Stop here to go back to where you were.` : "Everything is ready. Finish it, or stop it.";
    return `<p><b>The ${kind} is not finished.</b><span class="roomy"> ${text}</span></p>${paths.length ? "" : wayOut(go, "Finish it. Everything is ready.")}${wayOut(`git ${kind} --abort`, "Stop, and go back to where you were.")}`;
  }
  if (r.head.branch !== undefined) return "";
  const back = r.labels.some((l) => l.kind === "local" && l.name === n.branch) ? n.branch : "main";
  return `<p><b>You are on a commit, not on a branch.</b> New commits here have no label, so they are easy to lose.</p>${wayOut(`git switch ${back}`)}`;
}

/* The coach */

export const progressHTML = (p: Play): string => p.lesson.chapters.map((c, i) => {
  const mine = p.lesson.steps.map((s, k) => (s.chapter === i ? k : -1)).filter((k) => k >= 0), here = i === stepOf(p).chapter;
  const done = mine.filter((k) => k < p.step || (k === p.step && p.won !== null)).length;
  return `<button type="button" data-ch="${i}"${here ? ' class="now" aria-current="step"' : ""} data-tip="Chapter ${i + 1}: ${c}" aria-label="Go to chapter ${i + 1}: ${c}"><span><i style="transform:translateX(${done ? (done / mine.length) * 100 - 100 : -105}%)"></i></span></button>`;
}).join("");

// The commands of a lesson without their own names and messages, each one once.
const learned = (p: Play): string[] => [...new Set(p.lesson.steps.flatMap((s) => (s.command ? [/^(gh \S+ \S+|git remote \S+|git \S+( --?\S+)?|\S+)/.exec(s.command)![0]] : [])))];

function wonHTML(p: Play, n: Now): string {
  const s = stepOf(p), after = p.lesson.steps[p.step + 1];
  const saw = (type: string) => p.ran.some((r) => r.events.some((e) => e.type === type));
  const refused = !!s.refused && saw("rejected"), stopped = !!s.stops && saw("conflict");
  const title = refused ? "Rejected, as planned" : stopped ? "Stopped, as planned" : p.already ? "You did this one already" : after ? "What just happened" : "You did it";
  const go = after ? `<button type="button" class="pill" data-a="next">${after.chapter === s.chapter ? `Next: ${after.title}` : `Chapter ${after.chapter + 1}: ${p.lesson.chapters[after.chapter]}`}<kbd aria-hidden="true">Enter</kbd></button>`
    : p.lesson.then ? `<a class="pill" href="../${p.lesson.then.id}/">${p.lesson.then.name}</a><button type="button" class="link" data-ch="0">Do it again</button>` : '<button type="button" class="pill" data-ch="0">Do it again</button>';
  const news = (html: string) => (after ? `<div class="news">${html}</div>` : html); // a small screen docks it above the terminal
  return news(`<div class="won${refused || stopped ? " no" : ""}"><b>${ICON.check}${title}</b><p>${tell(typeof s.after === "string" ? s.after : s.after(n), n.branch)}</p></div>` +
    (after ? "" : `<h2>Commands you know now</h2><ul class="known">${learned(p).map((c) => `<li><code>${esc(c)}</code></li>`).join("")}</ul>`) +
    `<div class="row">${go}${!after && p.lesson.then ? "" : '<button type="button" class="link" data-a="restart">Restart this step</button>'}</div>`);
}

// What to tap for a step that can also be dragged. The menu of that thing has the step's command.
export function tapThing(drag: { what: string; onto: string }, branch: string): string {
  return named(drag.onto.startsWith("label:upstream/") ? `ref:laptop:${drag.onto.slice(6)}` : drag.what, branch); // your own label has no rebase in its menu
}
export function tapWords(drag: { what: string; onto: string }, branch: string): string {
  const thing = tapThing(drag, branch), [, kind, rest] = /^(\w+):(.+)$/s.exec(thing)!, [, repo, name] = /^(\w+):(.+)$/.exec(rest) ?? [];
  const where = kind === "repo" ? `<b>${rest === "fork" ? "you/lumen" : "lumen-dev/lumen"}</b> on the board`
    : kind === "ref" ? `the <b>${esc(name)}</b> label on your ${repo}` : `<b>${esc(rest)}</b> in ${kind === "staged" ? "Staged" : "Changed"}`;
  return `Or tap ${where}, and choose.${kind !== "repo" && thing === named(drag.what, branch) ? " Or hold it, then drag." : ""}`;
}

function taskHTML(p: Play, n: Now, read: string): string {
  const s = stepOf(p), page = new RegExp(`(?:^| )${s.id}:(\\S+)`).exec(read)?.[1], off = offPath(p), show = '<button type="button" data-a="show">Show me</button>';
  const words = s.parts?.map(([w, means]) => `<span tabindex="0" data-tip="${esc(means)}">${esc(named(w, n.branch)).replaceAll("/", "/<wbr>")}</span>`).join(" ");
  return `<p>${tell(s.text, n.branch)}</p>` + (off ? `<div class="news"><div class="off"><p>${tell(off, n.branch)}</p><button type="button" data-a="restart">Restart this step</button></div></div>` : "") +
    (words ? `<div class="cmd"><code>${words}</code><button type="button" class="ghost" data-a="copy" data-tip="Copy it for your own terminal">Copy</button>${show}</div>` : "") +
    (s.drag ? `<div class="drag">${ICON.hand}<span class="mouse">${tell(s.drag.say, n.branch)}</span><span class="touch">${tapWords(s.drag, n.branch)}</span></div>` : "") +
    `<div class="foot">${words ? "" : show}${off ? "" : '<button type="button" class="link" data-a="restart">Restart this step</button>'}${page ? `<a class="link" href="../git/${page}/">Read about it</a>` : ""}</div>`;
}

// read: the pages of the git book, as "step:page step:page".
export function coachCard(p: Play, read = ""): string {
  const s = stepOf(p), n = now(p);
  return `<div class="meta"><b>${p.lesson.chapters[s.chapter]}</b><span>Step ${p.step + 1} of ${p.lesson.steps.length}</span></div><h1 tabindex="-1">${s.title}</h1>` + (p.won === null ? taskHTML(p, n, read) : wonHTML(p, n));
}
