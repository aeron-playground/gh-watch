// What makes a page hard to use for people who see little, or who listen to it.
import type { Page } from "@playwright/test";

// The visible text that is too pale for its ground. The goal is 4.5, or 3 for large text.
export const faint = (page: Page): Promise<string[]> => page.evaluate(() => {
  type Color = [number, number, number, number];
  const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const read = (css: string): Color => { // any way to write a colour, as numbers
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = css;
    paint.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top: Color, low: Color): Color => [0, 1, 2].map((i) => top[i] * top[3] + low[i] * (1 - top[3])).concat(1) as Color;
  const light = (c: Color) => { const [r, g, b] = c.slice(0, 3).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ground = (el: Element | null, words: DOMRect): Color => {
    if (!el) return [255, 255, 255, 1];
    const css = getComputedStyle(el), c = read(css.backgroundColor), box = el.getBoundingClientRect(), x = words.left + words.width / 2, y = words.top + words.height / 2;
    if (c[3] === 0 || (css.overflowY === "visible" && (y < box.top || y > box.bottom || x < box.left || x > box.right))) return ground(el.parentElement, words); // a commit's number stands below its dot, a day's words beside it
    return c[3] === 1 ? c : over(c, ground(el.parentElement, words));
  };
  const clear = (el: Element | null): number => (el ? Number(getComputedStyle(el).opacity) * clear(el.parentElement) : 1);
  const all = new Set<string>();
  const check = (el: Element, words: string, css: CSSStyleDeclaration, box: DOMRect) => {
    const low = ground(el, box), ink = read(css.color), top = over([ink[0], ink[1], ink[2], ink[3] * clear(el)], low), size = parseFloat(css.fontSize);
    const [a, b] = [light(top), light(low)].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05), goal = size >= 24 || (size >= 18.66 && Number(css.fontWeight) >= 700) ? 3 : 4.5;
    if (ratio < goal) all.add(`${el.className || el.tagName} "${words.trim().slice(0, 24)}" ${ratio.toFixed(2)}`);
  };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement!, words = walk.currentNode.textContent!;
    if (!words.trim() || el.closest("script, style, noscript, .nojs, .said, .unseen, .sr-only, :disabled") || !el.checkVisibility({ visibilityProperty: true }) || !clear(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(walk.currentNode);
    check(el, words, getComputedStyle(el), range.getBoundingClientRect());
  }
  for (const el of document.querySelectorAll<HTMLInputElement>("input")) if (el.placeholder && el.checkVisibility()) check(el, el.placeholder, getComputedStyle(el, "::placeholder"), el.getBoundingClientRect());
  return [...all];
});

const CONTROLS = "button:not(:disabled), a[href], [role=button], input, textarea";

// Names that more than one usable control has. Two buttons for the same command may share one.
export const sameNames = (page: Page): Promise<string[]> => page.evaluate((controls) => {
  const seen = new Map<string, HTMLElement[]>();
  for (const el of document.querySelectorAll<HTMLElement>(controls)) {
    if (!el.checkVisibility({ visibilityProperty: true }) || el.closest(".nojs, [inert]")) continue;
    const name = (el.getAttribute("aria-label") ?? el.innerText).replace(/\s+/g, " ").trim();
    seen.set(name, [...(seen.get(name) ?? []), el]);
  }
  const command = (el: HTMLElement) => el.dataset.run ?? el.dataset.cmd;
  return [...seen].filter(([name, els]) => !name || (els.length > 1 && !els.every((el) => command(el) && command(el) === command(els[0])))).map(([name, els]) => `"${name}" ${els.length} times`);
}, CONTROLS);

// Text that is cut off, a page that is too wide, and controls that cannot be reached.
export const cutOff = (page: Page): Promise<string[]> => page.evaluate((controls) => {
  const all = new Set<string>(), wide = document.documentElement.scrollWidth, name = (el: Element) => `${el.className || el.id || el.tagName} "${(el.getAttribute("aria-label") ?? el.textContent!).trim().slice(0, 22)}"`;
  if (wide > innerWidth) all.add(`the page is ${wide} px wide`);
  for (const el of document.querySelectorAll<HTMLElement>("body *")) {
    if (!el.checkVisibility({ visibilityProperty: true }) || !el.textContent!.trim() || el.closest(".sug, .said, .unseen, .nojs, svg")) continue;
    const css = getComputedStyle(el), hides = (v: string) => v === "hidden" || v === "clip";
    if (css.textOverflow === "ellipsis" || css.webkitLineClamp !== "none") continue; // cut on purpose, and the tooltip or the terminal has the whole text
    if (hides(css.overflowX) && el.scrollWidth > el.clientWidth + 1) all.add(`${name(el)} is ${el.clientWidth} of ${el.scrollWidth} px wide`);
    if (hides(css.overflowY) && el.scrollHeight > el.clientHeight + 1) all.add(`${name(el)} is ${el.clientHeight} of ${el.scrollHeight} px high`);
  }
  for (const el of document.querySelectorAll<HTMLElement>(controls)) {
    if (!el.checkVisibility({ visibilityProperty: true }) || el.closest(".nojs")) continue;
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (r.left < -1 || r.right > innerWidth + 1) all.add(`${name(el)} is past the edge, ${Math.round(r.left)} to ${Math.round(r.right)}`);
    else if (!hit || !(el.contains(hit) || hit.contains(el))) all.add(`${name(el)} is covered`);
  }
  scrollTo({ top: 0, behavior: "instant" });
  return [...all];
}, CONTROLS);
