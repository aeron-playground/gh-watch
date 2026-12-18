// The panel's rows as HTML text. Runs at build time too, so the page shows them before any script loads.
import { moreItems } from "./state.ts";
import type { Col, DemoState, Item, Target } from "./state.ts";
import { COLUMN_TITLES, ageText, itemAge, moreText, noItemsText, number, rowName } from "./text.ts";

export interface Highlights {
  // "key#number" of an item that just arrived.
  freshItem?: string;
  // A row that just appeared or changed.
  freshRow?: string;
  // A row whose "+N" should pop.
  pop?: string;
  // A row drawn closed so that it can slide open.
  opening?: string;
}

const COLS: Col[] = [0, 1, 2];
const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]);
const NONE = "–";

export const lastText = (t: Target, nowMs: number): string =>
  t.checked && t.items.length ? ageText(t.items[0].atMs, nowMs) : NONE;

function itemHTML(t: Target, i: Item, nowMs: number, o: Highlights): string {
  const fresh = o.freshItem === `${t.key}#${i.n}` ? " fresh" : "";
  return `<button class="item${fresh}" data-act="item" data-n="${i.n}"><span class="kind ${i.kind}">${i.kind}</span> ` +
    `<span class="dim">#${i.n}</span> <span class="title">${esc(i.title)}</span> <span class="who">@${esc(i.who)}</span> ` +
    `<span class="age">${itemAge(i, nowMs)}</span></button>`;
}

function itemsHTML(s: DemoState, t: Target, nowMs: number, o: Highlights): string {
  if (!t.checked) return `<span class="none">${noItemsText(s)}</span>`;
  const more = moreItems(t, s.win);
  const links = COLS.filter((c) => more[c] > 0)
    .map((c) => `<button data-act="more">${moreText(c, more[c])}</button>`).join("");
  return t.items.map((i) => itemHTML(t, i, nowMs, o)).join("") + (links && `<span class="more">${links}</span>`);
}

function rowHTML(s: DemoState, t: Target, nowMs: number, o: Highlights): string {
  const { name, sub, person } = rowName(t.label);
  const label = esc(t.label);
  const cells = COLS.map((c) => {
    const n = t.counts[s.win][c];
    const plus = t.plus[c] ? ` <b class="plus${o.pop === t.key ? " pop" : ""}">+${number(t.plus[c])}</b>` : "";
    return `<span class="num" role="cell"><span class="n${n ? "" : " dim"}" data-col="${c}">${t.checked ? number(n) : NONE}</span>${plus}</span>`;
  }).join("");
  const shut = !t.open || o.opening === t.key;
  return `<div class="trow${o.freshRow === t.key ? " fresh" : ""}" role="rowgroup" data-key="${esc(t.key)}">` +
    `<div class="cells" role="row" data-act="toggle"><span class="target" role="cell">` +
    `<button class="tri" data-act="toggle" aria-expanded="${t.open}" aria-label="Items in ${label}">${t.open ? "▾" : "▸"}</button>` +
    `<button class="name${person ? " person" : ""}" data-act="link">${esc(name)}</button>` +
    (sub && `<span class="sub">${esc(sub)}</span>`) +
    `<button class="rm" data-act="remove" aria-label="Remove ${label}">✕</button></span>${cells}` +
    `<span class="last" role="cell">${lastText(t, nowMs)}</span></div>` +
    `<div class="items${shut ? " shut" : ""}" role="row"${shut ? " inert" : ""}><div role="cell" aria-colspan="5">${itemsHTML(s, t, nowMs, o)}</div></div></div>`;
}

export function gridHTML(s: DemoState, nowMs: number, o: Highlights = {}): string {
  const head = COLUMN_TITLES
    .map((text, i) => `<span role="columnheader"${i === 4 ? ' class="last"' : ""}>${text}</span>`).join("");
  return `<div class="head" role="rowgroup"><div class="cells" role="row">${head}</div></div>` +
    s.targets.map((t) => rowHTML(s, t, nowMs, o)).join("");
}

