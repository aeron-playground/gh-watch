// One tooltip for everything with data-tip, by mouse, by keyboard and by tap.
import { build } from "./dom.ts";
import { esc } from "./html.ts";
import type { Now } from "./lesson.ts";
import { realBranch } from "./moves.ts";

export interface Tips { show(el: Element): void; hide(): void }

const PLACES: [string, string][] = [["laptop", "your laptop"], ["fork", "your fork"], ["original", "the original"]];
const DELAY = 90;

export function createTips(root: HTMLElement, now: () => Now): Tips {
  const tip = build('<div class="tt" id="tt" role="tooltip" hidden></div>');
  root.append(tip);
  let on: Element | null = null, timer = 0;

  const twins = (id: string) => [...root.querySelectorAll<HTMLElement>(".board .commit[data-id]")].filter((el) => el.dataset.id === id);
  function where(el: HTMLElement): string {
    if (el.matches(".old")) return "An old copy. No branch has it.";
    const all = twins(el.dataset.id!), at = PLACES.filter(([id]) => all.some((x) => x.closest(`#${id}`) && !x.matches(".old"))).map(([, name]) => name);
    return at.length === 1 ? `Only on ${at[0]}.` : `On ${at.slice(0, -1).join(", ")} and ${at.at(-1)}.`;
  }

  function hide(): void {
    clearTimeout(timer);
    if (!on) return;
    on.removeAttribute("aria-describedby");
    for (const el of root.querySelectorAll(".twin")) el.classList.remove("twin");
    on = null;
    tip.hidden = true;
  }
  function show(el: Element): void {
    if (on === el) return;
    hide();
    const { tip: text, id, by, name } = (el as HTMLElement).dataset;
    if (!text) return;
    on = el;
    const real = name && el.matches("#laptop .tag") ? realBranch(now(), name) : null;
    tip.innerHTML = esc(text) + (id ? `<small>${id.slice(0, 7)} by ${esc(by ?? "")}. ${where(el as HTMLElement)}</small>` : real ? `<small>${real.say}</small>` : "");
    if (real) [...root.querySelectorAll<HTMLElement>(`#${real.place} .tag`)].find((x) => x.dataset.name === real.name)?.classList.add("twin");
    if (id) for (const twin of twins(id)) if (twin !== el) twin.classList.add("twin");
    tip.hidden = false;
    el.setAttribute("aria-describedby", "tt");
    const a = el.getBoundingClientRect(), b = tip.getBoundingClientRect(), above = a.top - b.height - 9;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - b.width - 8, a.left + a.width / 2 - b.width / 2))}px`;
    tip.style.top = `${above < 6 ? a.bottom + 9 : above}px`;
  }

  root.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch" || root.matches(".dragging")) return;
    const el = (e.target as Element).closest("[data-tip]");
    if (el === on) return;
    hide();
    if (el) timer = window.setTimeout(() => { if (el.isConnected) show(el); }, DELAY);
  });
  root.addEventListener("pointerleave", hide);
  root.addEventListener("focusin", (e) => {
    const el = e.target as Element;
    if (el.matches("[data-tip]:focus-visible")) show(el);
    else hide();
  });
  addEventListener("pointerdown", hide, true);
  addEventListener("scroll", hide, { capture: true, passive: true });
  addEventListener("keydown", (e) => { if (e.key === "Escape" || e.key === "Enter") hide(); }, true);
  return { show, hide };
}
