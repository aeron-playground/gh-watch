// What the grid shows: counts per window, "new since seen", the badge, ages and the expanded list.
import { WINDOW_MS } from "./state.ts";
import { COLUMNS } from "./targets.ts";
import type {
  Age, AuthorCount, Column, ColumnData, Expanded, ExpandedLine, Item, MoreCount, Range, State, Summary, Target,
  TargetState
} from "./types.ts";

export function eventTime(item: Item, column: Column): number | null {
  return column === "merged" ? item.mergedMs : item.createdMs;
}

// Search sorts merged by update time, so that is what bounds what we fetched.
export function sortTime(item: Item, column: Column): number {
  return column === "merged" ? item.updatedMs : item.createdMs;
}

// Items in [startMs, now] and whether the count is exact or only a floor.
export function countRange(col: ColumnData, column: Column, startMs: number, nowMs: number): Range {
  const matching: Item[] = [];
  let minSort = Infinity;
  for (let i = 0; i < col.items.length; i++) {
    const it = col.items[i];
    const t = eventTime(it, column);
    if (t !== null && t >= startMs) matching.push(it);
    minSort = Math.min(minSort, sortTime(it, column));
  }
  const fetchedAll = col.total <= col.items.length;
  // GitHub marks timed-out searches as incomplete, so their totals are only a floor.
  const incomplete = col.incomplete === true;
  if (!fetchedAll && startMs <= nowMs - WINDOW_MS) return { count: col.total, lowerBound: incomplete, items: matching };
  return { count: matching.length, lowerBound: incomplete || (!fetchedAll && !(minSort < startMs)), items: matching };
}

export function authorCounts(items: Item[]): AuthorCount[] {
  const counts: Record<string, number> = {};
  for (let i = 0; i < items.length; i++) counts[items[i].author] = (counts[items[i].author] || 0) + 1;
  const out: AuthorCount[] = [];
  for (const login in counts) out.push({ login: login, count: counts[login] });
  out.sort(function(a, b) { return b.count - a.count || (a.login < b.login ? -1 : a.login > b.login ? 1 : 0); });
  return out;
}

export function seenStart(lastSeenMs: number, nowMs: number): number {
  return Math.max(lastSeenMs || 0, nowMs - WINDOW_MS);
}

export function summarize(targetState: TargetState | null | undefined, window: string, lastSeenMs: number,
  nowMs: number): Summary {
  const start = window === "24h" ? nowMs - 24 * 3600000 : nowMs - WINDOW_MS;
  const newStart = seenStart(lastSeenMs, nowMs);
  const out = { lastMs: 0, seenCapped: (lastSeenMs || 0) < nowMs - WINDOW_MS } as Summary;
  for (let i = 0; i < COLUMNS.length; i++) {
    const c = COLUMNS[i];
    const col = targetState && targetState.columns ? targetState.columns[c] : null;
    if (!col) {
      out[c] = { count: 0, lowerBound: false, newCount: 0, newLowerBound: false, authors: [], items: [], missing: true };
      continue;
    }
    const shown = countRange(col, c, start, nowMs);
    const fresh = countRange(col, c, newStart, nowMs);
    const items = shown.items.slice().sort(function(a, b) { return (eventTime(b, c) ?? 0) - (eventTime(a, c) ?? 0); });
    for (let j = 0; j < col.items.length; j++) {
      const t = eventTime(col.items[j], c);
      if (t !== null && t > out.lastMs) out.lastMs = t;
    }
    out[c] = { count: shown.count, lowerBound: shown.lowerBound, newCount: fresh.count, newLowerBound: fresh.lowerBound,
      authors: authorCounts(shown.items), items: items, missing: false };
  }
  return out;
}

// New items since Mark seen, each URL once, across every watched target and column.
export function badge(state: State, targets: Target[], lastSeenMs: number, nowMs: number):
  { count: number; lowerBound: boolean } {
  const start = seenStart(lastSeenMs, nowMs);
  const seen: Record<string, boolean> = {};
  let count = 0;
  let lowerBound = false;
  for (let i = 0; i < targets.length; i++) {
    const ts = state.targets ? state.targets[targets[i].key] : null;
    if (!ts) continue;
    for (let j = 0; j < COLUMNS.length; j++) {
      const col = ts.columns[COLUMNS[j]];
      if (!col) continue;
      const r = countRange(col, COLUMNS[j], start, nowMs);
      if (r.lowerBound || r.count > r.items.length) lowerBound = true;
      for (let k = 0; k < r.items.length; k++) {
        if (!seen[r.items[k].url]) { seen[r.items[k].url] = true; count++; }
      }
    }
  }
  return { count: count, lowerBound: lowerBound };
}

export function ageParts(ms: number, nowMs: number): Age {
  const diff = Math.max(0, nowMs - ms);
  if (diff < 60000) return { n: 0, unit: "now" };
  if (diff < 3600000) return { n: Math.floor(diff / 60000), unit: "m" };
  if (diff < 48 * 3600000) return { n: Math.floor(diff / 3600000), unit: "h" };
  return { n: Math.floor(diff / (24 * 3600000)), unit: "d" };
}

// One newest-first list across the three columns for an expanded row.
export function expandedItems(summary: Summary | null | undefined, max: number): Expanded {
  const lines: ExpandedLine[] = [];
  let total = 0;
  if (!summary) return { lines: lines, more: 0 };
  for (let i = 0; i < COLUMNS.length; i++) {
    const c = summary[COLUMNS[i]];
    if (!c || c.missing) continue;
    total += c.count;
    for (let j = 0; j < c.items.length; j++) {
      lines.push({ column: COLUMNS[i], item: c.items[j], timeMs: eventTime(c.items[j], COLUMNS[i]) });
    }
  }
  lines.sort(function(a, b) { return (b.timeMs ?? 0) - (a.timeMs ?? 0); });
  const shown = lines.slice(0, max);
  const moreByColumn: Partial<Record<Column, MoreCount>> = {};
  let moreLowerBound = false;
  for (let k = 0; k < COLUMNS.length; k++) {
    const name = COLUMNS[k];
    const col = summary[name];
    if (!col || col.missing) continue;
    const seen = shown.filter(function(l) { return l.column === name; }).length;
    if (col.count - seen <= 0) continue;
    moreByColumn[name] = { count: col.count - seen, lowerBound: col.lowerBound };
    if (col.lowerBound) moreLowerBound = true;
  }
  return { lines: shown, more: Math.max(0, total - shown.length), moreByColumn: moreByColumn, moreLowerBound: moreLowerBound };
}
