// The three places: their commits, labels and lines, as elements that move and are not drawn again.
import { restore, view, type Event } from "@gh-watch/git-sim/start";
import { become, build, write, written } from "./dom.ts";
import { FINGER, ROOMY, TIGHT, boardPlan, edge, keyOf, tagsOf, type Picture, type Point, type Tag } from "./graph.ts";
import { PLACES, dotHTML, laneHTML, prCard, tagHTML, whoHTML, type Place } from "./html.ts";
import type { Now } from "./lesson.ts";
import { animate, calm, createMover } from "./motion.ts";
import { now } from "./runner.ts";
import type { Change, Store } from "./store.ts";

export const SHORT = "(max-height: 829px)"; // the same height is in learn.css
const SVG = "http://www.w3.org/2000/svg";
const NEXT = '<div class="commit next" data-drop="next" data-tip="Your next commit. It becomes real with git commit."></div>';

interface Lane {
  el: HTMLElement; inner: HTMLElement; svg: SVGElement; scroll: HTMLElement;
  commits: Map<string, HTMLElement>; tags: Map<string, HTMLElement>; next: Map<string, HTMLElement>;
  lines: Map<string, Line>;
}
type Moved = Extract<Event, { type: "ref" }>;
interface Line { el: SVGPathElement; from: string; to: string; gap: number; late: boolean } // from and to: ids of commits, or "next"
export interface Board {
  draw(n: Now, c: Change | null): void; // null: the first picture
  dot(place: Place, id: string): HTMLElement | undefined;
  finish(): void; // ends every move now
}

const path = (cls: string): SVGPathElement => {
  const p = document.createElementNS(SVG, "path");
  p.setAttribute("class", cls);
  return p;
};
const POP = [{ scale: 0 }, { scale: 1.2, offset: 0.6 }, { scale: 1 }], SHOW = [{ opacity: 0 }, { opacity: 1 }];

export function createBoard(root: HTMLElement, store: Store): Board {
  const board = root.querySelector<HTMLElement>(".board")!, short = matchMedia(SHORT), coarse = matchMedia("(pointer: coarse)");
  const lanes = new Map<Place, Lane>();
  let widths = new Map<string, number>(), room = 0, left = 0; // left: where the graphs are scrolled to
  const things = new Map<string, HTMLElement>(); // every commit and label, by "place key"
  let began = "", keep = new Set<string>(); // the laptop's commits when the step began

  // Puts moved things in place, and draws the lines that touch them again.
  const mover = createMover((moved) => {
    for (const [key, { x, y }] of moved) things.get(key)!.style.translate = `${x}px ${y}px`;
    for (const [p, l] of lanes) for (const { el, from, to, gap, late } of l.lines.values()) {
      if (!moved.has(`${p} ${from}`) && !moved.has(`${p} ${to}`)) continue;
      const a = mover.at(`${p} ${from}`)!, b = mover.at(`${p} ${to}`)!;
      el.setAttribute("d", to === "next" ? `M${a.x} ${a.y}L${b.x} ${b.y}` : edge(a, b, gap, late));
    }
  });

  // Builds a place's inside when it appears or goes away.
  function settle(n: Now, p: Place): void {
    const el = root.querySelector<HTMLElement>(`#${p}`)!, live = n.v.repos.some((r) => r.place === p);
    if (live === lanes.has(p) && el.dataset.drawn) return;
    el.dataset.drawn = "1";
    el.className = `lane ${p}${live ? "" : " empty"}`;
    el.innerHTML = laneHTML(n, p, '<div class="ginner"><svg aria-hidden="true"><path class="stem"/></svg></div>', "");
    room = 0;
    for (const key of things.keys()) if (key.startsWith(`${p} `)) { things.delete(key); mover.forget(key); }
    if (!live) return void lanes.delete(p);
    const scroll = el.querySelector<HTMLElement>(".gscroll")!, inner = el.querySelector<HTMLElement>(".ginner")!;
    lanes.set(p, { el, inner, scroll, svg: inner.querySelector("svg")!, commits: new Map(), tags: new Map(), next: new Map(), lines: new Map() });
    scroll.addEventListener("scroll", () => { if (Math.abs(scroll.scrollLeft - left) > 1) slide(scroll.scrollLeft); }, { passive: true }); // not for an echo of slide
  }
  // Scrolls every graph to the same place.
  function slide(to: number): void {
    left = to;
    for (const l of lanes.values()) l.scroll.scrollLeft = to;
  }

  function remember(n: Now): void {
    if (began === store.play.start) return;
    began = store.play.start;
    const w = { ...n.w };
    restore(w, began);
    keep = new Set(view(w).repos.find((r) => r.place === "laptop")?.commits.filter((c) => c.live).map((c) => c.id));
  }

  // Keeps one element per key, in step with the wanted HTML.
  function sync(p: Place, old: Map<string, HTMLElement>, want: Map<string, string>, into: HTMLElement): void {
    for (const [key, el] of old) if (!want.has(key)) {
      el.remove();
      old.delete(key);
      things.delete(`${p} ${key}`);
      mover.forget(`${p} ${key}`);
    }
    for (const [key, html] of want) {
      const el = old.get(key);
      if (el) { become(el, html); continue; }
      const fresh = build(html);
      written.set(fresh, html);
      into.append(fresh);
      old.set(key, fresh);
      things.set(`${p} ${key}`, fresh);
    }
  }

  function measure(tags: { html: string; el: HTMLElement }[]): void {
    for (const { html, el } of tags) if (!widths.has(html)) widths.set(html, el.offsetWidth);
  }

  // Sends everything in a place to where it belongs. born: which old commit a copy was made from.
  function paint(p: Place, l: Lane, n: Now, pic: Picture, glide: boolean, born: Map<string, string>): void {
    const r = n.v.repos.find((x) => x.place === p)!, stem = l.svg.querySelector(".stem")!;
    l.inner.style.width = `${pic.width}px`;
    l.inner.style.height = `${pic.height}px`;
    if (stem.getAttribute("d") !== pic.stem) {
      stem.setAttribute("d", pic.stem);
      if (glide) animate(stem, SHOW, { duration: 500 });
    }
    const spots: [string, Point, HTMLElement][] = [];
    for (const [id, at] of pic.dots) spots.push([`${p} ${id}`, at, l.commits.get(id)!]);
    for (const [key, at] of pic.tags) spots.push([`${p} ${key}`, at, l.tags.get(key)!]);
    if (pic.next) spots.push([`${p} next`, pic.next, l.next.get("next")!]);
    for (const [key, at, el] of spots) {
      const old = mover.at(`${p} ${born.get(key.slice(p.length + 1)) ?? ""}`);
      if (glide && !mover.at(key)) {
        if (old) mover.to(key, old, false); // a copy lifts off from the commit it was made from
        else animate(el, POP, { duration: 380 });
      }
      mover.to(key, at, glide);
    }
    const want = new Map<string, Omit<Line, "el">>();
    for (const c of r.commits) c.parents.forEach((parent, i) => {
      if (pic.dots.has(parent) && pic.dots.has(c.id)) want.set(`${c.id}<${parent}`, { from: parent, to: c.id, gap: pic.gap, late: i > 0 });
    });
    if (pic.next) want.set("next", { from: pic.next.from, to: "next", gap: pic.gap, late: false });
    for (const [key, line] of l.lines) if (!want.has(key)) { line.el.remove(); l.lines.delete(key); }
    for (const [key, line] of want) {
      const old = l.lines.get(key), el = old?.el ?? path(key === "next" ? "e dash" : "e");
      if (!old) {
        l.svg.append(el);
        if (glide) animate(el, SHOW, { duration: 420 });
      }
      if (!old || old.gap !== line.gap || old.from !== line.from) mover.touch(`${p} ${line.to}`);
      l.lines.set(key, { ...line, el });
    }
  }

  // Scrolls the graphs so that the branch or label that just moved is in view, or else the commit you stand on.
  function follow(n: Now, plan: Map<Place, Picture>, c: Change | null): void {
    if (c?.how === "note") return; // words in the terminal move nothing
    const moved = c?.result?.events.findLast((e): e is Moved => e.type === "ref" && !!e.to);
    const r = n.v.repos.find((r) => r.name === (moved?.repo ?? "laptop")), pic = r && plan.get(r.place), at = pic?.dots.get(moved?.to ?? r!.head.id);
    if (!at || pic!.width <= room) return;
    slide(at.x + 200 > left + room ? at.x + 200 - room : at.x - 80 < left ? at.x - 80 : left);
  }

  function draw(n: Now, c: Change | null): void {
    const glide = !calm() && (c?.how === "run" || c?.how === "back");
    const born = new Map(c?.result?.events.flatMap((e) => (e.type === "copy" ? e.pairs.map(([old, made]) => [made, old] as const) : [])));
    remember(n);
    for (const p of PLACES) settle(n, p);
    const labels: { html: string; el: HTMLElement }[] = [];
    const drawn = { keep, room: 0, sizes: { ...(short.matches ? TIGHT : ROOMY), ...(coarse.matches ? { lvl: FINGER } : {}) }, wide: () => 0 };
    const shown = boardPlan(n.v, drawn); // which commits are on the board does not depend on sizes
    for (const [p, l] of lanes) {
      const r = n.v.repos.find((x) => x.place === p)!, tags = tagsOf(r), html = new Map(tags.map((t) => [keyOf(t), tagHTML(t, p)]));
      sync(p, l.commits, new Map(r.commits.filter((c) => shown.get(p)!.dots.has(c.id)).map((c) => [c.id, dotHTML(c, p, c.live)])), l.inner);
      sync(p, l.tags, html, l.inner);
      sync(p, l.next, new Map(shown.get(p)!.next ? [["next", NEXT]] : []), l.inner);
      for (const [key, h] of html) labels.push({ html: h, el: l.tags.get(key)! });
      write(l.el.querySelector(".who")!, whoHTML(n, p));
      if (p === "laptop") continue; // files.ts draws what is under its graph
      const side = l.el.querySelector<HTMLElement>(".side")!, inside = p === "original" ? prCard(n) : "";
      write(side, inside);
      side.hidden = !inside;
    }
    // Everything is written. Now read the sizes once, and then only write again.
    measure(labels);
    room ||= Math.min(...[...lanes.values()].map((l) => l.scroll.clientWidth));
    const byKey = new Map([...lanes].flatMap(([p, l]) => [...l.tags].map(([key, el]) => [`${p} ${key}`, widths.get(written.get(el)!)!] as const)));
    const plan = boardPlan(n.v, { ...drawn, room, wide: (t: Tag, p) => byKey.get(`${p} ${keyOf(t)}`) ?? 0 });
    for (const [p, l] of lanes) paint(p, l, n, plan.get(p)!, glide, p === "laptop" ? born : new Map());
    mover.flush();
    follow(n, plan, c);
  }

  const again = () => { widths = new Map(); room = 0; draw(now(store.play), null); };
  for (const m of [short, coarse]) m.addEventListener("change", again);
  new ResizeObserver(() => { if (room) again(); }).observe(board);
  return { draw, dot: (p, id) => lanes.get(p)?.commits.get(id), finish: mover.finish };
}
