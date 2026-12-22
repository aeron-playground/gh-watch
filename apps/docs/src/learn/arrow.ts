// The dotted arrow that shows what to drag, and where to.
import { build } from "./dom.ts";

export interface Arrow { soon(): void; hide(): void }

const WAIT = 1100;
const between = (low: number, x: number, high: number): number => Math.min(high, Math.max(low, x));

// Is this end on the screen, and not under the bar or the terminal?
function seen(el: Element, x: number, y: number, r: DOMRect): boolean {
  const hit = document.elementFromPoint(between(r.left + 2, x, r.right - 2), between(r.top + 2, y, r.bottom - 2));
  return !!hit && (el.contains(hit) || hit.contains(el));
}

export function createArrow(root: HTMLElement, ends: () => [Element, Element] | null): Arrow {
  const svg = build('<svg class="arrow" aria-hidden="true" hidden><path class="halo"/><path class="line"/><path class="tip-end"/></svg>') as unknown as SVGSVGElement;
  const [halo, line, tip] = svg.querySelectorAll("path");
  let timer = 0;
  root.append(svg);

  function show(): void {
    const at = ends();
    if (!at) return;
    const a = at[0].getBoundingClientRect(), b = at[1].getBoundingClientRect(), pad = Math.min(84, b.width / 2, b.height / 2);
    const x = between(b.left + pad, a.left + a.width / 2, b.right - pad), y = between(b.top + pad, a.top + a.height / 2, b.bottom - pad);
    const sx = between(a.left - 6, x, a.right + 6), sy = between(a.top - 6, y, a.bottom + 6), long = Math.hypot(x - sx, y - sy);
    if (long < 36 || !seen(at[0], sx, sy, a) || !seen(at[1], x, y, b)) return;
    const ux = (x - sx) / long, uy = (y - sy) / long, tx = x - ux * 20, ty = y - uy * 20; // stops a little before the target
    const mx = (sx + tx) / 2 - uy * long * 0.12, my = (sy + ty) / 2 + ux * long * 0.12, turn = Math.hypot(tx - mx, ty - my), hx = (tx - mx) / turn, hy = (ty - my) / turn;
    const wing = (s: number) => `${tx - hx * 12 + s * hy * 7} ${ty - hy * 12 - s * hx * 7}`;
    for (const p of [halo, line]) p.setAttribute("d", `M${sx} ${sy}Q${mx} ${my} ${tx} ${ty}`);
    tip.setAttribute("d", `M${wing(1)}L${tx} ${ty}L${wing(-1)}`);
    svg.toggleAttribute("hidden", false);
  }
  function hide(): void {
    clearTimeout(timer);
    svg.toggleAttribute("hidden", true);
  }
  function soon(): void {
    hide();
    timer = window.setTimeout(show, WAIT);
  }
  addEventListener("resize", soon);
  addEventListener("scroll", (e) => { if (!(e.target as Element).closest?.(".log, .doc")) soon(); }, { capture: true, passive: true });
  return { soon, hide };
}
