// What the demo panel knows, and how each click or check changes it. No drawing in here.
import { addTarget as coreAdd, parseTarget, restoreTarget } from "@gh-watch/core";
import { inventTarget, startingTargets } from "./data.ts";
import { ERRORS, UNDO_MS, WAIT_MS } from "./rules.ts";

export type Col = 0 | 1 | 2;
export type Counts = readonly [opened: number, merged: number, issues: number];
export type Win = "24h" | "7d";
export type Kind = "PR" | "MRG" | "ISS";

export interface Item { kind: Kind; n: number; title: string; who: string; atMs: number; openedAtMs: number }
export interface Target {
  key: string;
  label: string;
  counts: Record<Win, Counts>;
  plus: Counts;
  next: number;
  items: Item[];
  open: boolean;
  // False until the first refresh after adding it. The plugin shows "–" until then.
  checked: boolean;
}
export interface Arrival { key: string; kind: Kind; title: string; who: string }
export interface DemoState {
  win: Win;
  budget: number;
  cost: number;
  updatedAtMs: number;
  waitUntilMs: number;
  refreshing: boolean;
  targets: Target[];
  removed: { target: Target; index: number; untilMs: number } | null;
}

export const HOURLY_LIMIT = 5000;
const MAX_ITEMS = 5;

export const colOf = (kind: Kind): Col => kind === "PR" ? 0 : kind === "MRG" ? 1 : 2;
const raise = (c: Counts, col: Col): Counts => [c[0] + +(col === 0), c[1] + +(col === 1), c[2] + +(col === 2)];
const labels = (s: DemoState) => s.targets.map((t) => t.label);

// The person a target follows, or "" for a whole repo.
function personOf(label: string): string {
  const p = parseTarget(label);
  return p.ok ? p.target.user : "";
}

const isPersonEverywhere = (label: string): boolean => {
  const p = parseTarget(label);
  return p.ok && p.target.kind === "user";
};

export function initialState(nowMs: number): DemoState {
  return { win: "24h", budget: 4987, cost: 5, updatedAtMs: nowMs - 60_000, waitUntilMs: 0, refreshing: false,
    targets: startingTargets(nowMs), removed: null };
}

export function addTarget(s: DemoState, text: string, nowMs: number): { state: DemoState; error: string | null } {
  const r = coreAdd(labels(s), text);
  if (!r.ok) return { state: s, error: ERRORS[r.error] };
  const label = r.list[r.list.length - 1];
  const parsed = parseTarget(label);
  const key = parsed.ok ? parsed.target.key : label;
  return { state: { ...s, targets: [...s.targets, inventTarget(key, label, personOf(label), nowMs)] }, error: null };
}

export function removeTarget(s: DemoState, key: string, nowMs: number): DemoState {
  const index = s.targets.findIndex((t) => t.key === key);
  if (index < 0) return s;
  return { ...s, targets: s.targets.filter((t) => t.key !== key),
    removed: { target: s.targets[index], index, untilMs: nowMs + UNDO_MS } };
}

// Core decides whether and where it goes back, so a duplicate or a 21st target is refused like in the plugin.
export function undoRemove(s: DemoState, nowMs: number): DemoState {
  if (!s.removed) return s;
  const { target, index, untilMs } = s.removed;
  const next = { ...s, removed: null };
  if (nowMs >= untilMs) return next;
  const restored = restoreTarget(labels(s), target.label, index);
  if (restored.length === s.targets.length) return next;
  const at = restored.indexOf(target.label);
  return { ...next, targets: [...s.targets.slice(0, at), target, ...s.targets.slice(at)] };
}

function withArrival(t: Target, a: Arrival, nowMs: number): Target {
  const col = colOf(a.kind);
  const item: Item = { kind: a.kind, n: t.next, title: a.title, who: personOf(t.label) || a.who, atMs: nowMs,
    openedAtMs: a.kind === "MRG" ? nowMs - 3 * 3_600_000 : nowMs };
  return { ...t, next: t.next + 1, items: [item, ...t.items].slice(0, MAX_ITEMS), plus: raise(t.plus, col),
    counts: { "24h": raise(t.counts["24h"], col), "7d": raise(t.counts["7d"], col) } };
}

// One round of checks. News costs 1 check and 3 searches, a quiet @user 1 search, a quiet repo nothing.
function check(s: DemoState, arrival: Arrival | null, nowMs: number): DemoState {
  let news = 0;
  let cost = 0;
  const targets = s.targets.map((t) => {
    const arrived = arrival !== null && arrival.key === t.key;
    if (!arrived && t.checked) {
      if (isPersonEverywhere(t.label)) cost += 1;
      return t;
    }
    news += 1;
    cost += 4;
    const checked = { ...t, checked: true };
    return arrived ? withArrival(checked, arrival, nowMs) : checked;
  });
  // Searches have their own limit, so only the checks use up the hourly budget. GitHub refills it every hour.
  const left = s.budget - news;
  return { ...s, targets, cost, budget: left > HOURLY_LIMIT - 200 ? left : HOURLY_LIMIT, updatedAtMs: nowMs };
}

export function startRefresh(s: DemoState, nowMs: number): { state: DemoState; started: boolean } {
  if (s.refreshing || nowMs < s.waitUntilMs) return { state: s, started: false };
  return { state: { ...s, refreshing: true }, started: true };
}

export function finishRefresh(s: DemoState, arrival: Arrival | null, nowMs: number): DemoState {
  return { ...check(s, arrival, nowMs), refreshing: false, waitUntilMs: nowMs + WAIT_MS };
}

// The demo's sped-up background refresh. It leaves the visitor's own Refresh button free.
export function backgroundCheck(s: DemoState, arrival: Arrival | null, nowMs: number): DemoState {
  return check(s, arrival, nowMs);
}

export function markSeen(s: DemoState): DemoState {
  return { ...s, targets: s.targets.map((t) => ({ ...t, plus: [0, 0, 0] as const })) };
}

export function setWindow(s: DemoState, win: Win): DemoState {
  return { ...s, win };
}

export function toggleOpen(s: DemoState, key: string): DemoState {
  return { ...s, targets: s.targets.map((t) => t.key === key ? { ...t, open: !t.open } : t) };
}

// Per column, how many items the open row does not list.
export function moreItems(t: Target, win: Win): Counts {
  const hidden = (col: Col) => t.counts[win][col] - t.items.filter((i) => colOf(i.kind) === col).length;
  return [hidden(0), hidden(1), hidden(2)];
}

export function badgeCount(s: DemoState): number {
  return s.targets.reduce((sum, t) => sum + t.plus[0] + t.plus[1] + t.plus[2], 0);
}

export function badgeText(n: number): string {
  return n === 0 ? "" : n > 99 ? "99+" : String(n);
}
