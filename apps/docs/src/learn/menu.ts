// The menu of a commit, a label, a file or a place, and the arrow keys inside a graph.
import { build } from "./dom.ts";
import { esc } from "./html.ts";
import type { Choice } from "./moves.ts";

export interface Menu { open(el: HTMLElement): boolean; close(): void } // open: false when there is nothing to choose

const step = (key: string, i: number, n: number): number | null =>
  key === "Home" ? 0 : key === "End" ? n - 1 : key === "ArrowDown" ? (i + 1) % n : key === "ArrowUp" ? (i + n - 1) % n : null;

export function createMenu(root: HTMLElement, o: { choices(what: string): Choice[]; pick(c: Choice): void }): Menu {
  let box: HTMLElement | null = null, from: HTMLElement | null = null;
  let shut: HTMLElement | null = null; // what the menu was open for when a press closed it

  function close(back = false): void {
    if (!box) return;
    const inside = box.contains(document.activeElement);
    box.remove();
    box = null;
    from?.removeAttribute("aria-expanded");
    if (back && inside && from?.isConnected) from.focus({ preventScroll: true });
  }
  function open(el: HTMLElement): boolean {
    close();
    if (shut === el) return !(shut = null); // a second click on the same thing only closes it
    const choices = o.choices(el.dataset.drag ?? "");
    if (!choices.length) return false;
    from = el;
    box = build(`<div class="menu" role="menu">${choices.map((c, i) => `<button type="button" role="menuitem" tabindex="-1" data-i="${i}">${esc(c.say)}<small>${esc(c.command)}</small></button>`).join("")}</div>`);
    box.setAttribute("aria-label", el.getAttribute("aria-label") ?? el.textContent!.trim());
    const items = [...box.querySelectorAll<HTMLElement>("button")];
    box.addEventListener("click", (e) => {
      const i = (e.target as Element).closest<HTMLElement>("[data-i]")?.dataset.i;
      e.stopPropagation();
      if (i === undefined) return;
      close();
      o.pick(choices[Number(i)]);
    });
    box.addEventListener("keydown", (e) => {
      const to = step(e.key, items.indexOf(document.activeElement as HTMLElement), items.length);
      if (to !== null) items[to].focus();
      else if (e.key === "Escape" || e.key === "Tab") close(true);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    root.append(box);
    el.setAttribute("aria-expanded", "true");
    const a = el.getBoundingClientRect(), b = box.getBoundingClientRect(), under = a.bottom + 8;
    box.style.left = `${Math.max(8, Math.min(innerWidth - b.width - 8, a.left))}px`;
    box.style.top = `${under + b.height > innerHeight - 8 ? Math.max(8, a.top - b.height - 8) : under}px`;
    items[0].focus({ preventScroll: true });
    return true;
  }

  addEventListener("pointerdown", (e) => {
    shut = null;
    if (!box || box.contains(e.target as Node)) return;
    shut = (e.target as Element).closest?.("[data-drag]") === from ? from : null;
    close();
  }, true);
  return { open, close: () => close() };
}

// Each graph is one stop for Tab. The arrow keys go from one thing in it to the next.
export function createSteps(root: HTMLElement): { refresh(): void } {
  const things = (graph: Element) => [...graph.querySelectorAll<HTMLElement>("button")];
  function only(graph: Element, el: HTMLElement): void {
    for (const x of things(graph)) if (x !== el && x.tabIndex === 0) x.tabIndex = -1;
    el.tabIndex = 0;
  }
  root.addEventListener("focusin", (e) => {
    const el = e.target as HTMLElement, graph = el.closest(".ginner");
    if (graph) only(graph, el);
  });
  root.addEventListener("keydown", (e) => {
    const el = e.target as HTMLElement, graph = el.closest(".ginner");
    if (!graph) return;
    const spots = new Map(things(graph).map((x) => [x, x.getBoundingClientRect()]));
    const row = [...spots.keys()].sort((a, b) => spots.get(a)!.left - spots.get(b)!.left || spots.get(a)!.top - spots.get(b)!.top);
    const i = row.indexOf(el), side = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const to = e.key === "Home" ? 0 : e.key === "End" ? row.length - 1 : side ? i + side : null;
    if (to === null) return;
    e.preventDefault();
    row[to]?.focus();
  });
  return {
    refresh() {
      for (const graph of root.querySelectorAll(".ginner")) {
        if (graph.querySelector('button[tabindex="0"]')) continue;
        const el = graph.querySelector<HTMLElement>(".tag.head, .tag.det") ?? graph.querySelector<HTMLElement>("button");
        if (el) el.tabIndex = 0;
      }
    },
  };
}
