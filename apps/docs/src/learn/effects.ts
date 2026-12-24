// The small shows that explain a change. Each one follows an event of the simulator, never a guess.
import type { Event, View } from "@gh-watch/git-sim/start";
import type { Board } from "./board.ts";
import { build } from "./dom.ts";
import type { Place } from "./html.ts";
import { animate, calm } from "./motion.ts";
import { SMALL } from "./sheet.ts";
import type { Change } from "./store.ts";

export interface Effects {
  before(c: Change): () => void; // looks at the old picture, and gives back the show for the new one
  finale(): void;
}

type Box = Pick<DOMRect, "left" | "top" | "width" | "height">;
const MANY = 10; // more dots than this do not fly one by one
const FLY = 460, GAP = 70;
const COLORS = ["ac", "ora", "grn", "red", "hi", "them"].map((c) => `var(--${c})`);
const nameOf = (path: string): string => `[data-drag="${path}"]`;

// Comes with the second download. Until then a change is only drawn.
export function createEffects(root: HTMLElement, board: Board): Effects {
  const all = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)];
  const chips = (kind: "file" | "staged") => new Map(all(`#laptop .chip[data-drag^="${kind}:"]`).map((el) => [el.dataset.drag!.slice(kind.length + 1), { el, box: el.getBoundingClientRect() }]));
  // The full size of a commit's dot, also while it is still growing.
  function boxOf(el: HTMLElement): Box {
    const r = el.getBoundingClientRect(), { offsetWidth: width, offsetHeight: height } = el;
    return { left: r.left + (r.width - width) / 2, top: r.top + (r.height - height) / 2, width, height };
  }
  const small = matchMedia(SMALL), down = () => (small.matches ? scrollY : 0); // a small page scrolls, and these shows move along with it
  const ink = (el: Element) => (el.matches(".you") ? "var(--you)" : "var(--them)");

  // Something small in front of the page, gone when its show ends.
  function extra(cls: string, box: Box, color: string): HTMLElement {
    const el = build(`<div class="${cls}" aria-hidden="true"></div>`);
    el.style.cssText = `left:${box.left}px;top:${box.top + down()}px;width:${box.width}px;height:${box.height}px;--c:${color}`;
    root.append(el);
    return el;
  }
  function ripple(box: Box, color: string, delay = 0): void {
    const el = extra("ripple", box, color);
    animate(el, [{ scale: 1, opacity: 0.9 }, { scale: 2.5, opacity: 0 }], { duration: 600, delay, fill: "backwards" }, () => el.remove());
  }
  function flash(place: string, color: string, delay = 0): void {
    const panel = root.querySelector(`#${place} .panel`);
    if (!panel) return;
    const el = panel.appendChild(build('<div class="flash" aria-hidden="true"></div>'));
    el.style.setProperty("--c", color);
    animate(el, [{ opacity: 0 }, { opacity: 0.4, offset: 0.25 }, { opacity: 0 }], { duration: 700, delay, fill: "backwards" }, () => el.remove());
  }
  function glide(el: Element | null, from: DOMRect | undefined, ms = 420): () => void {
    const to = el?.getBoundingClientRect();
    if (!el || !from || !to) return () => {};
    return () => animate(el, [{ translate: `${from.left - to.left}px ${from.top - to.top}px` }, { translate: "0 0" }], { duration: ms });
  }
  const bump = (el: Element | null) => { if (el) animate(el, [{ scale: 1 }, { scale: 1.35, offset: 0.4 }, { scale: 1 }], { duration: 450 }); };
  const enter = (el: Element | null, y = 10) => { if (el) animate(el, [{ opacity: 0, translate: `0 ${y}px` }, { opacity: 1, translate: "0 0" }], { duration: 450 }); };

  const placeOf = (v: View, name: string): Place | undefined => v.repos.find((r) => r.name === name)?.place;

  // Commits fly from one place to another, one after the other.
  function transfer(from: Place, to: Place, ids: string[]): () => void {
    const trips = ids.slice(-MANY).flatMap((id) => {
      const a = board.dot(from, id), b = board.dot(to, id);
      return a && b ? [{ b, from: boxOf(a), to: boxOf(b) }] : [];
    });
    return () => {
      trips.forEach(({ b, from: s, to: t }, i) => {
        const delay = i * GAP, dot = extra("fly", s, ink(b)), x = t.left - s.left, y = t.top - s.top;
        animate(b, [{ opacity: 0 }, { opacity: 0 }], { duration: delay + FLY });
        animate(dot, [{ translate: "0 0", scale: 1 }, { translate: `${x * 0.5}px ${y * 0.5}px`, scale: 1.25, offset: 0.5 }, { translate: `${x}px ${y}px`, scale: 1 }], { duration: FLY, delay, easing: "ease-in-out", fill: "both" }, () => dot.remove());
        ripple(t, ink(b), delay + FLY);
      });
      flash(to, "var(--gold)", Math.max(0, trips.length - 1) * GAP + FLY);
    };
  }

  // The conflicts in the open file, and the part of each one that is in view.
  const clashes = () => all("#laptop .clash").map((el) => {
    const r = el.getBoundingClientRect(), doc = el.closest(".doc")!.getBoundingClientRect(), top = Math.max(r.top, doc.top);
    return { text: el.textContent, box: { left: r.left, top, width: r.width, height: Math.max(0, Math.min(r.bottom, doc.bottom) - top) } };
  });

  // A push that is refused: the commits fly up, hit the other place and fall back.
  function rejected(v: View, to: Place): () => void {
    const there = new Set(v.repos.find((r) => r.place === to)?.commits.map((c) => c.id)), lane = root.querySelector(`#${to}`)!;
    const mine = v.repos.find((r) => r.place === "laptop")!.commits.filter((c) => c.live && !there.has(c.id)).slice(-MANY).flatMap((c) => board.dot("laptop", c.id) ?? []);
    const wall = lane.getBoundingClientRect().bottom - 34, trips = mine.map((el) => ({ el, box: boxOf(el) }));
    return () => {
      trips.forEach(({ el, box }, i) => {
        const dot = extra("fly", box, ink(el)), y = wall - box.top;
        animate(dot, [{ translate: "0 0", opacity: 1 }, { translate: `0 ${y}px`, opacity: 1, offset: 0.4 }, { translate: `0 ${y + 26}px`, opacity: 1, offset: 0.55 }, { translate: "0 0", opacity: 0 }], { duration: 950, delay: i * GAP, easing: "ease-in-out", fill: "backwards" }, () => dot.remove());
      });
      animate(lane, [0, -7, 7, -5, 4, 0].map((x) => ({ translate: `${x}px 0` })), { duration: 420, delay: 360 });
      flash(to, "var(--red)", 360);
    };
  }

  // What was staged flies into the new commit.
  function committed(id: string, place: Place, staged: ReturnType<typeof chips>): () => void {
    const dot = board.dot(place, id), to = dot && boxOf(dot);
    if (!dot || !to) return () => {};
    return () => {
      if (place === "laptop") for (const { el, box } of [...staged.values()].slice(0, MANY)) {
        const copy = extra("fly chipped", box, "var(--you)");
        copy.textContent = el.textContent;
        animate(copy, [{ translate: "0 0", scale: 1, opacity: 1 }, { translate: `${to.left + to.width / 2 - box.left - box.width / 2}px ${to.top + to.height / 2 - box.top - box.height / 2}px`, scale: 0.25, opacity: 0.3 }], { duration: 480, easing: "ease-in-out" }, () => copy.remove());
      }
      ripple(to, ink(dot), place === "laptop" && staged.size ? 460 : 260);
    };
  }

  function show(e: Event, c: Change, old: { file: ReturnType<typeof chips>; staged: ReturnType<typeof chips>; head?: DOMRect; torn: ReturnType<typeof clashes> }): () => void {
    const v = c.after, card = () => root.querySelector<HTMLElement>("#original .pr");
    switch (e.type) {
      case "commit": return committed(e.id, placeOf(v, e.repo) ?? "laptop", old.staged);
      case "transfer": {
        const from = placeOf(v, e.from), to = placeOf(v, e.to);
        return from && to ? transfer(from, to, e.ids) : () => {};
      }
      case "rejected": {
        const to = placeOf(v, e.to);
        return to ? rejected(v, to) : () => {};
      }
      case "copy": {
        const made = e.pairs.flatMap(([, id]) => board.dot("laptop", id) ?? []);
        return () => { for (const dot of made) animate(dot, [{ scale: 1 }, { scale: 1.3, offset: 0.4 }, { scale: 1 }], { duration: 480 }); };
      }
      case "head": {
        const go = glide(root.querySelector("#laptop .tag.head i, #laptop .tag.det"), old.head, 520), doc = root.querySelector("#laptop .doc");
        return () => { go(); if (doc) animate(doc, [{ opacity: 0.2 }, { opacity: 1 }], { duration: 400 }); };
      }
      case "staged": {
        const all = e.paths.map((p) => glide(root.querySelector(nameOf(`staged:${p}`)), old.file.get(p)?.box));
        return () => all.forEach((go) => go());
      }
      case "unstaged": {
        const all = e.paths.map((p) => glide(root.querySelector(nameOf(`file:${p}`)), old.staged.get(p)?.box));
        return () => all.forEach((go) => go());
      }
      case "files": {
        const left = all("#laptop .clash"), solved = left.length < old.torn.length ? old.torn.find((x, i) => x.text !== left[i]?.textContent) : undefined;
        if (solved) return () => { const el = extra("shut", solved.box, "var(--ora)"); animate(el, [{ scale: "1 1", opacity: 0.9 }, { scale: "1 0", opacity: 0.4 }], { duration: 300 }, () => el.remove()); };
        return () => { for (const line of all("#laptop .doc .fresh").slice(0, 20)) animate(line, [{ opacity: 0.2 }, { opacity: 1 }], { duration: 500 }); };
      }
      case "conflict": return () => flash("laptop", "var(--red)");
      case "merge": {
        const dot = board.dot("laptop", v.repos.find((r) => r.place === "laptop")?.head.id ?? ""), box = dot && boxOf(dot);
        return () => { if (dot && box) ripple(box, ink(dot), 320); };
      }
      case "place": {
        const place = placeOf(v, e.repo);
        return () => { if (place) enter(root.querySelector(`#${place}`), 14); };
      }
      case "pr": return () => {
        if (e.change === "opened") enter(card());
        else if (e.change === "review") enter(card()?.querySelector(".say") ?? null);
        else bump(card()?.querySelector(e.change === "updated" ? ".count" : ".st") ?? null);
      };
      default: return () => {};
    }
  }

  return {
    before(c) {
      const events = c.result?.events ?? [];
      if (calm() || c.how !== "run" || !events.length) return () => {};
      const old = { file: chips("file"), staged: chips("staged"), head: root.querySelector("#laptop .tag.head i, #laptop .tag.det")?.getBoundingClientRect(), torn: clashes() };
      // First every show looks at the new picture, then all of them begin. So the page is measured once.
      return () => { for (const go of events.map((e) => show(e, c, old))) go(); };
    },
    finale() {
      if (calm()) return;
      const r = root.querySelector(".coach")!.getBoundingClientRect();
      for (let i = 0; i < 36; i++) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.3, far = 170 + Math.random() * 260, x = Math.cos(angle) * far, y = Math.sin(angle) * far;
        const bit = extra("bit", { left: r.left + r.width / 2, top: r.top + 90, width: 9, height: 14 }, COLORS[i % COLORS.length]);
        animate(bit, [{ transform: "none", opacity: 1 }, { transform: `translate(${x}px,${y}px) rotate(${Math.random() * 540}deg)`, opacity: 1, offset: 0.35 },
          { transform: `translate(${x * 1.25}px,${y + 520}px) rotate(${Math.random() * 1080}deg)`, opacity: 0 }], { duration: 1500 + Math.random() * 700 }, () => bit.remove());
      }
    },
  };
}
