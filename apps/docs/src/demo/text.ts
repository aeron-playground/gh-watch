// The words the demo panel shows, taken from the plugin's own text file.
import { ageParts, parseTarget } from "@gh-watch/core";
import en from "../../../omarchy/i18n/en.json" with { type: "json" };
import { HOURLY_LIMIT } from "./state.ts";
import type { Col, DemoState, Item } from "./state.ts";

const fill = (text: string, ...values: (string | number)[]) =>
  values.reduce<string>((out, v, i) => out.replace("%" + (i + 1), String(v)), text);
export const number = (n: number): string => n.toLocaleString("en-US");

export const COLUMN_TITLES = [en["col.target"], en["col.opened"], en["col.merged"], en["col.issues"], en["col.last"]];
export const UNDO_LABEL = en["button.undo"];
export const removedText = (label: string): string => fill(en["panel.removed"], label);

export function ageText(atMs: number, nowMs: number): string {
  const p = ageParts(atMs, nowMs);
  return p.unit === "now" ? en["age.now"] : fill(en[`age.${p.unit}`], p.n);
}

export const updatedText = (s: DemoState, nowMs: number): string =>
  fill(en["panel.updated"], ageText(s.updatedAtMs, nowMs));

export function itemAge(item: Item, nowMs: number): string {
  const at = ageText(item.atMs, nowMs);
  return item.kind === "MRG" ? fill(en["line.merged"], at, ageText(item.openedAtMs, nowMs)) : fill(en["line.opened"], at);
}

export function rowName(label: string): { name: string; sub: string; person: boolean } {
  const p = parseTarget(label);
  if (!p.ok || p.target.kind === "repo") return { name: label, sub: "", person: false };
  const sub = p.target.kind === "user" ? en["row.everywhere"] : fill(en["row.in"], p.target.repo);
  return { name: "@" + p.target.user, sub, person: true };
}

export function moreText(col: Col, n: number): string {
  const forms = [en["line.more.opened"], en["line.more.merged"], en["line.more.issues"]][col];
  return fill(n === 1 ? forms.one : forms.other, number(n));
}

export const noItemsText = (s: DemoState): string => en[`line.none.${s.win}`];

export const waitSeconds = (s: DemoState, nowMs: number): number =>
  Math.max(0, Math.ceil((s.waitUntilMs - nowMs) / 1000));

export function refreshLabel(s: DemoState, nowMs: number): string {
  if (s.refreshing) return en["button.refreshing"];
  const wait = waitSeconds(s, nowMs);
  return wait > 0 ? fill(en["button.refreshIn"], wait) : en["button.refresh"];
}

export function footerParts(s: DemoState, nowMs: number): string[] {
  const parts = [
    fill(en["footer.budget"], number(s.budget), number(HOURLY_LIMIT)),
    fill(en["footer.cost"], number(s.cost)),
  ];
  const wait = waitSeconds(s, nowMs);
  if (wait > 0) parts.push(fill(en["footer.next"], wait));
  return parts;
}
