// The saved state: its shape, loading it safely from disk, and turning search results into items.
import { API_REPO_RE, MAX_LOGIN, MAX_TITLE, parseTime, sanitizeText, validEtag } from "./http.ts";
import { COLUMNS, MAX_TARGETS, itemUrl, movedName, parseTarget, validRepo, validUser } from "./targets.ts";
import type { ColumnData, Item, Loose, State, TargetState, TargetStatus } from "./types.ts";

export const STATE_VERSION = 1;
export const STALE_MS = 3600000;
export const WINDOW_MS = 7 * 24 * 3600000;
export const MAX_ITEMS = 100;

const STATUSES: readonly TargetStatus[] = Object.freeze(["ok", "error", "notFound", "stopped", "moved"] as TargetStatus[]);

interface RawItem {
  number?: unknown;
  title?: unknown;
  user?: { login?: unknown } | null;
  repository_url?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
  pull_request?: { merged_at?: unknown } | null;
}

// Search items -> small bounded records; links are rebuilt, never copied from the response.
export function normalizeItems(body: unknown, max: number): Item[] {
  const out: Item[] = [];
  const items = body ? (body as { items?: ArrayLike<RawItem | null> }).items : undefined;
  if (!items || typeof items.length !== "number") return out;
  for (let i = 0; i < items.length && out.length < max; i++) {
    const it: RawItem = items[i] || {};
    const repo = API_REPO_RE.exec(String(it.repository_url || ""));
    if (!repo || !validUser(repo[1]) || !validRepo(repo[2])) continue;
    const number = Number(it.number);
    const created = parseTime(it.created_at);
    const updated = parseTime(it.updated_at);
    if (!(number > 0) || Math.floor(number) !== number || created === null || updated === null) continue;
    const isPr = !!it.pull_request;
    const merged = it.pull_request ? parseTime(it.pull_request.merged_at) : null;
    const fullName = repo[1] + "/" + repo[2];
    out.push({
      url: "https://github.com/" + fullName + (isPr ? "/pull/" : "/issues/") + number,
      repo: fullName,
      number: number,
      isPr: isPr,
      title: sanitizeText(it.title, MAX_TITLE),
      author: sanitizeText(it.user && it.user.login, MAX_LOGIN) || "ghost",
      createdMs: created,
      updatedMs: updated,
      mergedMs: merged
    });
  }
  return out;
}

export function emptyState(): State {
  return { version: STATE_VERSION, lastSeenMs: 0, updatedMs: 0, pausedUntilMs: 0, backoffMs: 0, targets: {} };
}

export function newTargetState(): TargetState {
  return { etag: "", pollMs: 60000, nextAllowedMs: 0, notFound: 0, status: "ok", error: "", movedTo: "",
    columns: { opened: null, merged: null, issues: null } };
}

export function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x));
}

export function num(x: unknown, fallback: number): number {
  const n = Number(x);
  return typeof x === "number" && isFinite(n) ? n : fallback;
}

export function validItem(it: unknown): it is Item {
  if (!it || typeof it !== "object" || itemUrl(it) === "") return false;
  const x = it as Loose;
  if (typeof x.title !== "string" || typeof x.author !== "string" || typeof x.repo !== "string") return false;
  if (!((x.number as number) > 0) || !isFinite(x.createdMs as number) || !isFinite(x.updatedMs as number)) return false;
  return x.mergedMs === null || isFinite(x.mergedMs as number);
}

export function loadColumn(c: unknown): ColumnData | null {
  if (!c || typeof c !== "object") return null;
  const x = c as Loose;
  if (!Array.isArray(x.items)) return null;
  return { total: num(x.total, 0), items: x.items.filter(validItem).slice(0, MAX_ITEMS),
    searchedMs: num(x.searchedMs, 0), incomplete: x.incomplete === true };
}

export function loadTargetState(t: unknown): TargetState {
  const out = newTargetState();
  if (!t || typeof t !== "object") return out;
  const x = t as Loose;
  out.etag = validEtag(x.etag) ? String(x.etag) : "";
  out.pollMs = num(x.pollMs, 60000) > 0 ? num(x.pollMs, 60000) : 60000;
  out.nextAllowedMs = num(x.nextAllowedMs, 0);
  out.notFound = num(x.notFound, 0);
  out.status = STATUSES.indexOf(x.status as TargetStatus) !== -1 ? x.status as TargetStatus : "ok";
  out.movedTo = movedName(x.movedTo);
  out.error = sanitizeText(x.error, 80);
  const cols = (x.columns || {}) as Loose;
  for (let i = 0; i < COLUMNS.length; i++) out.columns[COLUMNS[i]] = loadColumn(cols[COLUMNS[i]]);
  return out;
}

// Loads the state file; anything broken becomes empty, but a running pause is always kept.
export function parseState(text: unknown, nowMs: number): State {
  let data: unknown = null;
  try { data = JSON.parse(String(text || "")); } catch (e) { data = null; }
  const state = emptyState();
  if (!data || typeof data !== "object") return state;
  const d = data as Loose;
  const until = num(d.pausedUntilMs, 0);
  if (until > nowMs) {
    state.pausedUntilMs = until;
    state.backoffMs = num(d.backoffMs, 0);
  }
  if (d.version !== STATE_VERSION) return state;
  state.lastSeenMs = num(d.lastSeenMs, 0);
  state.updatedMs = num(d.updatedMs, 0);
  const targets = d.targets;
  if (!targets || typeof targets !== "object" || Array.isArray(targets)) return state;
  let count = 0;
  for (const key in targets) {
    if (count >= MAX_TARGETS) break;
    const parsed = parseTarget(key);
    if (!parsed.ok || parsed.target.key !== key) continue;
    state.targets[key] = loadTargetState((targets as Loose)[key]);
    count++;
  }
  return state;
}

export function serializeState(state: State): string {
  return JSON.stringify(state);
}

export function pruneState(state: State, keys: string[]): State {
  const out = clone(state);
  out.targets = {};
  for (let i = 0; i < keys.length; i++) if (state.targets[keys[i]]) out.targets[keys[i]] = clone(state.targets[keys[i]]);
  return out;
}

export function markSeen(state: State, nowMs: number): State {
  const out = clone(state);
  out.lastSeenMs = nowMs;
  return out;
}
