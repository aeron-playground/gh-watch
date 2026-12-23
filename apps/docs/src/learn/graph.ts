// Where everything on the board goes: columns, rows, labels and lines. Only numbers, no page.
import type { RepoView, View } from "@gh-watch/git-sim/start";
import { isStaged } from "./state.ts";

export interface Sizes {
  r: number; // a dot's radius
  ab0: number; // room above a bare row
  ab: number; // room above a row with labels
  tt: number; // from a dot up to its label
  th: number; // a label's height
  lvl: number; // from one line of labels to the next
  be: number; // room below a row
}
export const ROOMY: Sizes = { r: 15, ab0: 20, ab: 50, tt: 46, th: 24, lvl: 27, be: 38 };
export const TIGHT: Sizes = { r: 13, ab0: 15, ab: 44, tt: 41, th: 22, lvl: 25, be: 33 }; // for short windows
export const FINGER = 28; // lvl on a touch screen: two labels never share a tap
export const PADL = 46, PADR = 176; // room left of the first column, and right of the last one for labels
const LINE = 350; // labels of one commit go to a second line after this width
const GAP = 4, SIDE = 13; // between two labels, and between a dot and the label beside it

export interface Tag { name: string; id: string; kind: "local" | "remote" | "head"; here: boolean } // here: HEAD is on it
export interface Point { x: number; y: number }
export interface Picture { gap: number; width: number; height: number; dots: Map<string, Point>; tags: Map<string, Point>; stem: string; next: (Point & { from: string }) | null }

export const keyOf = (t: Pick<Tag, "kind" | "name">): string => `${t.kind}:${t.name}`;

// A commit's column: the longest way from a first commit, counted over all places.
export function depths(v: Pick<View, "repos">): Map<string, number> {
  const parents = new Map(v.repos.flatMap((r) => r.commits.map((c) => [c.id, c.parents] as const)));
  const out = new Map<string, number>();
  const depth = (id: string): number => {
    let d = out.get(id);
    if (d === undefined) out.set(id, (d = Math.max(-1, ...(parents.get(id) ?? []).map(depth)) + 1));
    return d;
  };
  for (const id of parents.keys()) depth(id);
  return out;
}

// The commits to draw. An old copy stays while another place has it, or while keep holds it.
export function visible(v: Pick<View, "repos">, place: string, keep: Set<string>): string[] {
  const has = (r: RepoView, id: string) => r.commits.some((c) => c.live && c.id === id);
  return (v.repos.find((r) => r.place === place)?.commits ?? [])
    .filter((c) => c.live || keep.has(c.id) || v.repos.some((r) => r.place !== place && has(r, c.id))).map((c) => c.id);
}

export function tagsOf(r: RepoView): Tag[] {
  const mine = r.place === "laptop";
  const tags: Tag[] = r.labels.map(({ name, id, kind }) => ({ name, id, kind, here: mine && kind === "local" && name === r.head.branch }));
  if (mine && !r.head.branch) tags.push({ name: "HEAD", id: r.head.id, kind: "head", here: true });
  return tags;
}
const rank = (t: Tag): number => (t.here ? 0 : t.kind === "local" ? 1 : t.name.startsWith("origin/") ? 2 : 3);

export const gapFor = (room: number, maxDepth: number): number => Math.min(124, Math.max(66, (room - PADL - PADR) / Math.max(4, maxDepth)));

// The row of each commit. A row follows first parents only, so no two of its commits share a column.
function rowsOf(r: RepoView, ids: string[], tags: Tag[], depth: Map<string, number>): Map<string, number> {
  const parents = new Map(r.commits.map((c) => [c.id, c.parents])), shown = new Set(ids), row = new Map<string, number>();
  let free = 0;
  const claim = (from: string): void => {
    let any = false;
    for (let id: string | undefined = from; id && shown.has(id) && !row.has(id); id = parents.get(id)?.[0]) {
      row.set(id, free);
      any = true;
    }
    if (any) free++;
  };
  const isMain = (t: Tag) => /(^|\/)main$/.test(t.name);
  const mains = tags.filter(isMain).sort((a, b) => depth.get(b.id)! - depth.get(a.id)!);
  for (const t of [...mains, ...tags.filter((x) => !isMain(x))]) claim(t.id);
  for (const id of [...ids].reverse()) claim(id); // what no label reaches by first parents, newest first
  return row;
}

interface Stack { id: string; tags: Tag[]; how: "above" | "beside" | "under"; level: number; left: number; stem: boolean }
export interface PictureOptions { gap: number; width: number; sizes: Sizes; wide: (t: Tag) => number; next: boolean }

export function picture(r: RepoView, ids: string[], depth: Map<string, number>, { gap, width, sizes: m, wide, next }: PictureOptions): Picture {
  const tags = tagsOf(r).sort((a, b) => rank(a) - rank(b)), row = rowsOf(r, ids, tagsOf(r), depth);
  const parents = new Map(r.commits.map((c) => [c.id, c.parents])), rows = Math.max(...row.values()) + 1;
  const X = (id: string) => PADL + depth.get(id)! * gap;
  const above: number[] = Array(rows).fill(m.ab0), below: number[] = Array(rows).fill(m.be);
  const placed: { a: number; b: number; level: number }[][] = Array.from({ length: rows }, () => []);
  const stacks: Stack[] = [];
  const total = (list: Tag[]) => list.reduce((n, t) => n + wide(t) + GAP, -GAP);

  for (const id of ids.filter((i) => tags.some((t) => t.id === i)).sort((a, b) => depth.get(a)! - depth.get(b)!)) {
    const list = tags.filter((t) => t.id === id), at = row.get(id)!;
    const goesOn = ids.some((c) => row.get(c) === at && parents.get(c)![0] === id);
    if (at > 0 && !goesOn) { // the end of a branch: its labels go beside it, or under the line of a merge
      const under = ids.some((c) => parents.get(c)!.includes(id)), room = (m.lvl / 2) * list.length + 8;
      if (!under) {
        above[at] = Math.max(above[at], room);
        below[at] = Math.max(below[at], room);
      }
      stacks.push({ id, tags: list, how: under ? "under" : "beside", level: 0, left: 0, stem: true });
      continue;
    }
    // Labels on one commit sit side by side, and a long list goes on in the line above.
    const lines: Tag[][] = [[]];
    for (const t of list) {
      if (lines.at(-1)!.length && total([...lines.at(-1)!, t]) > LINE) lines.push([]);
      lines.at(-1)!.push(t);
    }
    let level = 0;
    for (const line of lines) {
      const a = Math.max(6, X(id) - total(line) / 2), b = a + total(line);
      while (placed[at].some((q) => q.level === level && a - 6 < q.b && b + 6 > q.a)) level++;
      placed[at].push({ a, b, level });
      above[at] = Math.max(above[at], m.ab + m.lvl * level);
      stacks.push({ id, tags: line, how: "above", level, left: a, stem: line === lines[0] });
      level++;
    }
  }

  // The dashed "next commit" circle goes after the tip, or under it when that place is taken.
  const tip = r.head.id, tipRow = row.get(tip) ?? 0;
  const taken = ids.some((c) => row.get(c) === tipRow && depth.get(c) === depth.get(tip)! + 1);
  const drop = stacks.some((s) => s.id === tip && s.how === "under") ? 5 + m.th + m.r + 6 : m.be + 2;
  if (next && taken) below[tipRow] = Math.max(below[tipRow], drop + m.r + 4);

  const Y: number[] = [];
  for (let i = 0; i < rows; i++) Y[i] = i ? Y[i - 1] + below[i - 1] + above[i] : 4 + above[0];
  const dots = new Map(ids.map((id) => [id, { x: X(id), y: Y[row.get(id)!] }]));
  const from = dots.get(tip);
  const circle = next && from ? { x: from.x + (taken ? gap * 0.55 : gap), y: from.y + (taken ? drop : 0), from: tip } : null;

  const out = new Map<string, Point>();
  let stem = "", right = width;
  for (const s of stacks) {
    const { x, y } = dots.get(s.id)!, start = circle && !taken && s.id === tip ? circle.x : x; // labels step aside for the circle
    let left = s.how === "above" ? s.left : start + m.r + SIDE;
    s.tags.forEach((t, i) => {
      const top = s.how === "above" ? y - m.tt - m.lvl * s.level : s.how === "under" ? y + 5 : y + (i - (s.tags.length - 1) / 2) * m.lvl - m.th / 2;
      out.set(keyOf(t), { x: left, y: top });
      right = Math.max(right, left + wide(t) + 8);
      if (s.how !== "beside") left += wide(t) + GAP;
    });
    const near = m.r * 0.7 + 2;
    if (s.how === "under") stem += `M${start + near} ${y + near}L${start + m.r + SIDE} ${y + 5 + m.th / 2}`;
    else if (s.how === "beside") stem += `M${start + m.r + 2} ${y}H${start + m.r + SIDE}`;
    else if (s.stem) stem += `M${x} ${y - m.r - 2}V${y - m.tt + m.th - m.lvl * s.level}`;
  }
  return { gap, width: right, height: Y[rows - 1] + below[rows - 1], dots, tags: out, stem, next: circle };
}

// Whether something waits for the next commit. Files in conflict do not count.
export const staged = (r: RepoView): boolean => r.files.some(isStaged);

// The pictures of all places, with shared columns and one width, so they line up and scroll together.
export function boardPlan(v: Pick<View, "repos">, o: { keep: Set<string>; room: number; sizes: Sizes; wide: (t: Tag, place: RepoView["place"]) => number }): Map<RepoView["place"], Picture> {
  const depth = depths(v), shown = v.repos.map((r) => visible(v, r.place, o.keep)), next = v.repos.some((r) => r.place === "laptop" && staged(r));
  const last = Math.max(4, ...shown.flat().map((id) => depth.get(id)!)) + (next ? 1 : 0), gap = gapFor(o.room, last);
  const width = PADL + last * gap + PADR;
  const all = v.repos.map((r, i) => [r.place, picture(r, shown[i], depth, { gap, width, sizes: o.sizes, wide: (t) => o.wide(t, r.place), next: next && r.place === "laptop" })] as const);
  const widest = Math.max(...all.map(([, p]) => p.width));
  return new Map(all.map(([place, p]) => [place, { ...p, width: widest }]));
}

// The line from parent a to child b. A merge's second line (late) stays on a's row until the end.
export function edge(a: Point, b: Point, gap: number, late: boolean): string {
  if (a.y === b.y) return `M${a.x} ${a.y}H${b.x}`;
  const from = late ? b.x - gap : a.x, to = from + gap, mid = (from + to) / 2;
  return `M${a.x} ${a.y}L${from} ${a.y}C${mid} ${a.y} ${mid} ${b.y} ${to} ${b.y}L${b.x} ${b.y}`;
}
