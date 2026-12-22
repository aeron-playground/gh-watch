// The three places: their commits, labels and lines, kept as elements that move instead of being drawn again.
import { restore, view } from "@gh-watch/git-sim/start";
import { ROOMY, TIGHT, boardPlan, edge, keyOf, tagsOf, type Picture, type Point, type Tag } from "./graph.ts";
import { PLACES, dotHTML, filesPanel, laneHTML, prCard, tagHTML, whoHTML, type Place } from "./html.ts";
import type { Now } from "./lesson.ts";
import { now, stepOf } from "./runner.ts";
import type { Store } from "./store.ts";

export const SHORT = "(max-height: 829px)"; // the same height is in learn.css
const SVG = "http://www.w3.org/2000/svg";
const NEXT = '<div class="commit next" data-drop="next" data-tip="Your next commit. It becomes real with git commit."></div>';

interface Lane {
  el: HTMLElement; inner: HTMLElement; svg: SVGElement; scroll: HTMLElement;
  commits: Map<string, HTMLElement>; tags: Map<string, HTMLElement>; edges: Map<string, SVGPathElement>;
  next: HTMLElement | null; dash: SVGPathElement | null;
}
export interface Board {
  draw(n: Now): void;
  lane(place: Place): Lane | undefined;
}

const written = new WeakMap<Element, string>();
// Changes an element's inside only when it is different.
function write(el: Element, html: string): void {
  if (written.get(el) === html) return;
  written.set(el, html);
  el.innerHTML = html;
}
const made = document.createElement("template");
function build(html: string): HTMLElement {
  made.innerHTML = html;
  return made.content.firstElementChild as HTMLElement;
}
// Makes an element look like the given HTML, and keeps the element itself.
function become(el: HTMLElement, html: string): void {
  if (written.get(el) === html) return;
  written.set(el, html);
  const to = build(html), focused = el.tabIndex;
  for (const a of [...el.attributes]) if (!to.hasAttribute(a.name) && a.name !== "style") el.removeAttribute(a.name);
  for (const a of to.attributes) el.setAttribute(a.name, a.value);
  el.tabIndex = focused;
  if (el.innerHTML !== to.innerHTML) el.innerHTML = to.innerHTML;
}
const path = (cls: string): SVGPathElement => {
  const p = document.createElementNS(SVG, "path");
  p.setAttribute("class", cls);
  return p;
};
const place = (el: HTMLElement, { x, y }: Point): void => { el.style.translate = `${x}px ${y}px`; };

export function createBoard(root: HTMLElement, store: Store): Board {
  const board = root.querySelector<HTMLElement>(".board")!, short = matchMedia(SHORT);
  const lanes = new Map<Place, Lane>();
  let widths = new Map<string, number>(), room = 0;
  let began = "", keep = new Set<string>(); // the laptop's commits when the step began

  // Builds a place's inside when it appears or goes away.
  function settle(n: Now, p: Place): void {
    const el = root.querySelector<HTMLElement>(`#${p}`)!, live = n.v.repos.some((r) => r.place === p);
    if (live === lanes.has(p) && el.dataset.drawn) return;
    el.dataset.drawn = "1";
    el.className = `lane ${p}${live ? "" : " empty"}`;
    el.innerHTML = laneHTML(n, p, '<div class="ginner"><svg aria-hidden="true"><path class="stem"/></svg></div>', "");
    room = 0;
    if (!live) return void lanes.delete(p);
    const scroll = el.querySelector<HTMLElement>(".gscroll")!, inner = el.querySelector<HTMLElement>(".ginner")!;
    lanes.set(p, { el, inner, scroll, svg: inner.querySelector("svg")!, commits: new Map(), tags: new Map(), edges: new Map(), next: null, dash: null });
    scroll.addEventListener("scroll", () => { for (const l of lanes.values()) if (l.scroll !== scroll) l.scroll.scrollLeft = scroll.scrollLeft; }, { passive: true });
  }

  function remember(n: Now): void {
    if (began === store.play.start) return;
    began = store.play.start;
    const w = { ...n.w };
    restore(w, began);
    keep = new Set(view(w).repos.find((r) => r.place === "laptop")?.commits.filter((c) => c.live).map((c) => c.id));
  }

  // Keeps one element per key, in step with the wanted HTML.
  function sync(old: Map<string, HTMLElement>, want: Map<string, string>, into: HTMLElement): void {
    for (const [key, el] of old) if (!want.has(key)) { el.remove(); old.delete(key); }
    for (const [key, html] of want) {
      const el = old.get(key);
      if (el) { become(el, html); continue; }
      const fresh = build(html);
      written.set(fresh, html);
      into.append(fresh);
      old.set(key, fresh);
    }
  }

  function measure(tags: { html: string; el: HTMLElement }[]): void {
    for (const { html, el } of tags) if (!widths.has(html)) widths.set(html, el.offsetWidth);
  }

  function paint(p: Place, l: Lane, n: Now, pic: Picture): void {
    const r = n.v.repos.find((x) => x.place === p)!;
    l.inner.style.width = `${pic.width}px`;
    l.inner.style.height = `${pic.height}px`;
    l.svg.querySelector(".stem")!.setAttribute("d", pic.stem);
    for (const [id, at] of pic.dots) place(l.commits.get(id)!, at);
    for (const [key, at] of pic.tags) place(l.tags.get(key)!, at);
    const lines = new Set<string>();
    for (const c of r.commits) c.parents.forEach((parent, i) => {
      const a = pic.dots.get(parent), b = pic.dots.get(c.id), key = `${c.id}<${parent}`;
      if (!a || !b) return;
      lines.add(key);
      let line = l.edges.get(key);
      if (!line) { l.edges.set(key, (line = path("e"))); l.svg.append(line); }
      line.setAttribute("d", edge(a, b, pic.gap, i > 0));
    });
    for (const [key, line] of l.edges) if (!lines.has(key)) { line.remove(); l.edges.delete(key); }
    if (!pic.next) {
      l.next?.remove();
      l.dash?.remove();
      l.next = l.dash = null;
      return;
    }
    if (!l.next) { l.inner.append((l.next = build(NEXT))); l.svg.append((l.dash = path("e dash"))); }
    const from = pic.dots.get(pic.next.from)!;
    place(l.next, pic.next);
    l.dash!.setAttribute("d", `M${from.x} ${from.y}L${pic.next.x} ${pic.next.y}`);
  }

  // Scrolls the graphs so that the commit you stand on is in view.
  function follow(n: Now, pic: Picture | undefined): void {
    const l = lanes.get("laptop"), at = l && pic?.dots.get(n.v.repos.find((r) => r.place === "laptop")!.head.id);
    if (!l || !at || pic!.width <= room) return;
    const left = l.scroll.scrollLeft, to = at.x + 200 > left + room ? at.x + 200 - room : at.x - 80 < left ? at.x - 80 : left;
    if (Math.abs(to - left) > 2) l.scroll.scrollLeft = to;
  }

  function draw(n: Now): void {
    remember(n);
    for (const p of PLACES) settle(n, p);
    const labels: { html: string; el: HTMLElement }[] = [];
    const drawn = { keep, room: 0, sizes: short.matches ? TIGHT : ROOMY, wide: () => 0 };
    const shown = boardPlan(n.v, drawn); // which commits are on the board does not depend on sizes
    for (const [p, l] of lanes) {
      const r = n.v.repos.find((x) => x.place === p)!, tags = tagsOf(r), html = new Map(tags.map((t) => [keyOf(t), tagHTML(t, p)]));
      sync(l.commits, new Map(r.commits.filter((c) => shown.get(p)!.dots.has(c.id)).map((c) => [c.id, dotHTML(c, p, c.live)])), l.inner);
      sync(l.tags, html, l.inner);
      for (const [key, h] of html) labels.push({ html: h, el: l.tags.get(key)! });
      write(l.el.querySelector(".who")!, whoHTML(n, p));
      const side = l.el.querySelector<HTMLElement>(".side")!, inside = p === "original" ? prCard(n) : p === "laptop" ? filesPanel(n, "README.md", stepOf(store.play).edit) : "";
      write(side, inside);
      side.hidden = !inside;
    }
    // Everything is written. Now read the sizes once, and then only write again.
    measure(labels);
    room ||= Math.min(...[...lanes.values()].map((l) => l.scroll.clientWidth));
    const byKey = new Map([...lanes].flatMap(([p, l]) => [...l.tags].map(([key, el]) => [`${p} ${key}`, widths.get(written.get(el)!)!] as const)));
    const plan = boardPlan(n.v, { ...drawn, room, wide: (t: Tag, p) => byKey.get(`${p} ${keyOf(t)}`) ?? 0 });
    for (const [p, l] of lanes) paint(p, l, n, plan.get(p)!);
    follow(n, plan.get("laptop"));
  }

  const again = () => { widths = new Map(); room = 0; draw(now(store.play)); };
  short.addEventListener("change", again);
  new ResizeObserver(() => { if (room) again(); }).observe(board);
  return { draw, lane: (p) => lanes.get(p) };
}
