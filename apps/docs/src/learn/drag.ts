// Dragging a place, a label, a commit or a file onto something, with mouse, pen or finger.
import { build } from "./dom.ts";
import { esc } from "./html.ts";

export interface Drag { cancel(): void }
interface Spot { el: HTMLElement; line: string; box: DOMRect; small: boolean; best: boolean } // best: what the lesson asks for
interface Held { el: HTMLElement; what: string; x: number; y: number; id: number; ghost: HTMLElement | null; spots: Spot[]; over: Spot | null; wait: number; far: boolean } // wait: the timer of a finger, far: it left its place

const START = 6; // how far the pointer goes before a press becomes a drag
const HOLD = 300; // ms that a finger or a pen rests before it drags, because a swipe scrolls
const SHAKE = 10; // a resting finger moves this much
const NEAR = 46; // a drop this close to a commit or a label counts

// What a drop on this element means, in the words of moves.ts.
function tokenOf(el: HTMLElement): string | undefined {
  const { drop, id, name, dot } = el.dataset;
  return drop ?? (id ? `dot:${id}` : el.matches(".det") ? `dot:${dot}` : name ? `label:${name}` : undefined);
}
// The element a token stands for, or none when it is not on the page.
export function spotOf(root: HTMLElement, onto: string): HTMLElement | undefined {
  return [...root.querySelectorAll<HTMLElement>(".board [data-drop], #laptop .ginner .tag, #laptop .ginner .commit")].find((el) => tokenOf(el) === onto);
}
const away = (b: DOMRect, x: number, y: number): number => Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));

// A small copy of the thing, to carry along.
function copyOf(el: HTMLElement): HTMLElement {
  const ghost = build('<div class="carry" aria-hidden="true"></div>');
  if (el.matches(".who")) ghost.innerHTML = `<span class="tag">${esc(el.querySelector("b")!.textContent!)}</span>`;
  else {
    const copy = ghost.appendChild(el.cloneNode(true)) as HTMLElement;
    for (const a of [...copy.attributes]) if (a.name !== "class") copy.removeAttribute(a.name);
    copy.classList.remove("twin");
    copy.tabIndex = -1;
  }
  return ghost;
}

export function createDrag(root: HTMLElement, o: { command(what: string, onto: string): string | null; best(what: string): string | null; begin(): void; drop(line: string): void; missed(what: string, onto?: string): void }): Drag {
  const tip = build('<div class="tip" aria-hidden="true" hidden></div>');
  let held: Held | null = null, frame = 0, x = 0, y = 0;
  let swallow = false; // the click that comes after a drag is not a click

  function lift(h: Held): void {
    o.begin();
    const best = o.best(h.what);
    for (const el of root.querySelectorAll<HTMLElement>(".board [data-drop], #laptop .ginner .commit, #laptop .ginner .tag")) {
      const token = tokenOf(el), line = token ? o.command(h.what, token) : null;
      if (line === null || el === h.el) continue;
      h.spots.push({ el, line, box: el.getBoundingClientRect(), small: !el.dataset.drop, best: token === best });
    }
    for (const s of h.spots) s.el.classList.add("target", ...(s.best ? ["best"] : []));
    root.classList.toggle("asked", h.spots.some((s) => s.best)); // the other targets step back
    h.ghost = copyOf(h.el);
    root.append(h.ghost, tip);
    root.classList.add("dragging");
    root.setPointerCapture(h.id);
  }
  function rest(h: Held): void {
    ({ x, y } = h);
    lift(h);
    frame ||= requestAnimationFrame(follow);
  }

  function hit(h: Held): Spot | null {
    for (let el = document.elementFromPoint(x, y); el; el = el.parentElement) {
      const s = h.spots.find((spot) => spot.el === el);
      if (s) return s;
    }
    const near = h.spots.filter((s) => s.small).map((s) => ({ s, d: away(s.box, x, y) })).filter(({ d }) => d <= NEAR);
    return near.sort((a, b) => Number(b.s.best) - Number(a.s.best) || a.d - b.d)[0]?.s ?? null;
  }
  function follow(): void {
    frame = 0;
    if (!held?.ghost) return;
    const over = held.far ? hit(held) : null;
    held.ghost.style.transform = `translate(${x}px,${y}px)`;
    tip.style.transform = `translate(${Math.min(x + 18, innerWidth - 330)}px,${Math.min(y + 22, innerHeight - 44)}px)`;
    if (over === held.over) return;
    held.over?.el.classList.remove("aim");
    over?.el.classList.add("aim");
    held.over = over;
    tip.hidden = !over;
    tip.classList.toggle("go", !!over);
    tip.textContent = over?.line ?? "";
  }
  function letGo(): void {
    if (!held) return;
    const { ghost, spots, id, wait } = held;
    held = null;
    clearTimeout(wait);
    if (!ghost) return;
    cancelAnimationFrame(frame);
    frame = 0;
    for (const s of spots) s.el.classList.remove("target", "best", "aim");
    ghost.remove();
    tip.remove();
    tip.hidden = true;
    root.classList.remove("dragging", "asked");
    if (root.hasPointerCapture(id)) root.releasePointerCapture(id);
  }

  root.addEventListener("pointerdown", (e) => {
    swallow = false;
    letGo();
    const el = (e.target as Element).closest<HTMLElement>("[data-drag]");
    const finger = e.pointerType !== "mouse"; // a pen scrolls too
    if (!el || e.button !== 0 || !e.isPrimary || (finger && el.matches(".who"))) return; // a finger there scrolls the page
    const h: Held = held = { el, what: el.dataset.drag!, x: e.clientX, y: e.clientY, id: e.pointerId, ghost: null, spots: [], over: null, wait: 0, far: false };
    if (finger) h.wait = window.setTimeout(rest, HOLD, h);
  });
  root.addEventListener("pointermove", (e) => {
    if (!held || e.pointerId !== held.id) return;
    ({ clientX: x, clientY: y } = e);
    held.far ||= Math.hypot(x - held.x, y - held.y) >= (held.wait ? SHAKE : START);
    if (!held.ghost) {
      if (!held.far) return;
      if (held.wait) return letGo(); // it moved too early: a swipe
      lift(held);
    }
    frame ||= requestAnimationFrame(follow);
  });
  root.addEventListener("pointerup", (e) => {
    if (!held || e.pointerId !== held.id) return;
    if (held.far) {
      ({ clientX: x, clientY: y } = e);
      follow(); // the last move may still wait for its frame
      swallow = true;
      setTimeout(() => { swallow = false; }, 300);
    }
    const { what, far } = held, line = held.over?.line;
    letGo();
    if (line) o.drop(line);
    else if (far) o.missed(what, document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]")?.dataset.drop);
  });
  root.addEventListener("pointercancel", letGo); // also when the browser starts to scroll
  root.addEventListener("touchmove", (e) => { if (held?.ghost) e.preventDefault(); }, { passive: false }); // no scrolling during a drag
  root.addEventListener("contextmenu", (e) => { if (held?.ghost) e.preventDefault(); }); // the browser's own long press
  root.addEventListener("dragstart", (e) => e.preventDefault()); // the browser's own way of dragging
  addEventListener("blur", letGo);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && held?.ghost) letGo(); }, true);
  addEventListener("click", (e) => {
    if (!swallow || e.detail === 0) return; // 0: a click made by the keyboard
    swallow = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);
  return { cancel: letGo };
}
