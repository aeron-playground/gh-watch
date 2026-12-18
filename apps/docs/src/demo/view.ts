// Draws a DemoState into the panel, with the small motions that show what changed.
import { gridHTML, lastText } from "./html.ts";
import type { Highlights } from "./html.ts";
import { badgeCount, badgeText } from "./state.ts";
import type { DemoState } from "./state.ts";
import { footerParts, itemAge, refreshLabel, removedText, updatedText, waitSeconds } from "./text.ts";

export interface DrawOptions extends Highlights {
  // Count the numbers from their old value to the new one.
  roll?: boolean;
  // Pop the badge, because something new arrived.
  popBadge?: boolean;
}

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const restart = (el: Element, cls: string) => {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
};

function rollNumber(el: HTMLElement, from: number, to: number) {
  if (from === to || reducedMotion()) return;
  const start = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - start) / 700);
    el.textContent = Math.round(from + (to - from) * (1 - (1 - k) ** 3)).toLocaleString("en-US");
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
  };
  el.textContent = from.toLocaleString("en-US");
  requestAnimationFrame(step);
}

export function createView(scene: HTMLElement) {
  const find = <T extends HTMLElement>(selector: string) => scene.querySelector<T>(selector)!;
  const panel = find(".panel");
  const grid = find(".grid");
  const icon = find(".barIcon");
  const badge = find(".barIcon small");
  const undo = find(".undo");
  const refresh = find(".refresh");
  const input = find<HTMLInputElement>(".add input");
  const error = find(".error");
  const toast = find(".toast");
  let toastTimer = 0;

  const row = (key: string) =>
    [...grid.querySelectorAll<HTMLElement>(".trow")].find((r) => r.dataset.key === key) ?? null;

  function numbers(): Map<string, number> {
    const out = new Map<string, number>();
    for (const el of grid.querySelectorAll<HTMLElement>(".n")) {
      out.set(el.closest<HTMLElement>(".trow")!.dataset.key + "|" + el.dataset.col, Number(el.textContent!.replace(/,/g, "")) || 0);
    }
    return out;
  }

  // Redrawing replaces the rows, so the keyboard focus is put back on the same button.
  function keepFocus(redraw: () => void) {
    const at = grid.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    const key = at?.closest<HTMLElement>(".trow")?.dataset.key;
    const { act, n } = at?.dataset ?? {};
    const top = grid.scrollTop;
    redraw();
    grid.scrollTop = top;
    if (!key || !act) return;
    const selector = `button[data-act="${act}"]` + (n ? `[data-n="${n}"]` : "");
    row(key)?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  }

  // The parts that change every second: ages, the countdown and the footer.
  function tick(s: DemoState, now: number) {
    find(".updated").textContent = updatedText(s, now);
    find(".foot").textContent = footerParts(s, now).join(" · ");
    refresh.setAttribute("aria-disabled", String(s.refreshing || waitSeconds(s, now) > 0));
    const label = refreshLabel(s, now);
    if (refresh.dataset.label !== label) {
      refresh.dataset.label = label;
      refresh.textContent = label;
      if (s.refreshing) refresh.insertAdjacentHTML("afterbegin", '<span class="spin" aria-hidden="true">↻</span> ');
    }
    for (const t of s.targets) {
      const r = row(t.key);
      if (!r) continue;
      r.querySelector(".last")!.textContent = lastText(t, now);
      r.querySelectorAll(".age").forEach((el, i) => { if (t.items[i]) el.textContent = itemAge(t.items[i], now); });
    }
  }

  function drawBadge(s: DemoState, pop: boolean) {
    const text = badgeText(badgeCount(s));
    if (text) badge.textContent = text;
    badge.classList.toggle("gone", text === "");
    icon.setAttribute("aria-label", text ? `GitHub watch, ${text} new` : "GitHub watch");
    if (pop) {
      restart(badge, "pop");
      restart(icon, "glow");
    }
    window.dispatchEvent(new CustomEvent("ghw:badge", { detail: { text, pop } }));
  }

  function draw(s: DemoState, now: number, o: DrawOptions = {}) {
    const before = o.roll ? numbers() : null;
    keepFocus(() => { grid.innerHTML = gridHTML(s, now, reducedMotion() ? { ...o, opening: undefined } : o); });
    tick(s, now);
    drawBadge(s, o.popBadge ?? false);
    undo.hidden = s.removed === null;
    if (s.removed) undo.querySelector(".removed")!.textContent = removedText(s.removed.target.label);
    for (const b of panel.querySelectorAll<HTMLElement>("[data-act=w24], [data-act=w7]")) {
      const on = (b.dataset.act === "w24") === (s.win === "24h");
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    }
    if (before) {
      for (const el of grid.querySelectorAll<HTMLElement>(".n")) {
        const to = Number(el.textContent!.replace(/,/g, ""));
        if (!Number.isNaN(to)) rollNumber(el, before.get(el.closest<HTMLElement>(".trow")!.dataset.key + "|" + el.dataset.col) ?? 0, to);
      }
    }
    if (o.opening && !reducedMotion()) {
      const items = row(o.opening)?.querySelector<HTMLElement>(".items");
      void items?.offsetHeight;
      items?.classList.remove("shut");
      items?.removeAttribute("inert");
    }
  }

  return {
    scene, panel, grid, icon, input, undo, refresh, row, draw, tick,

    setOpen(open: boolean) {
      panel.classList.toggle("closed", !open);
      panel.inert = !open;
      icon.setAttribute("aria-expanded", String(open));
      if (!open) return;
      grid.querySelectorAll<HTMLElement>(".head, .trow").forEach((r, i) => r.style.setProperty("--i", String(i)));
      restart(panel, "opening");
      setTimeout(() => panel.classList.remove("opening"), 900);
    },

    // Closing a row only slides it shut. The next draw gives the same result.
    shutRow(key: string) {
      const r = row(key);
      r?.querySelector(".items")?.classList.add("shut");
      r?.querySelector(".items")?.setAttribute("inert", "");
      const tri = r?.querySelector(".tri");
      tri?.setAttribute("aria-expanded", "false");
      if (tri) tri.textContent = "▸";
    },

    fadePlus() {
      grid.querySelectorAll(".plus").forEach((p) => p.classList.add("gone"));
    },

    // Scrolls inside the panel only. The page itself never moves.
    showRow(key: string) {
      const r = row(key);
      if (!r) return;
      const box = grid.getBoundingClientRect();
      const at = r.getBoundingClientRect();
      if (at.top < box.top) grid.scrollTop += at.top - box.top;
      else if (at.bottom > box.bottom) grid.scrollTop += Math.min(at.bottom - box.bottom, at.top - box.top);
    },

    showError(text: string) {
      error.textContent = text;
      if (text) restart(find(".add"), "shake");
    },

    toast(text: string) {
      toast.textContent = text;
      toast.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toast.classList.remove("show"), 4200);
    },

    clearToast() { toast.classList.remove("show"); },

    setTheme(name: string) {
      panel.dataset.theme = name;
      for (const b of scene.querySelectorAll<HTMLElement>("[data-theme-name]")) {
        b.setAttribute("aria-pressed", String(b.dataset.themeName === name));
      }
    },
  };
}

export type View = ReturnType<typeof createView>;
