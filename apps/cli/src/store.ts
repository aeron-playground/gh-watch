// The CLI's files. Writes go to a temp file first, then replace the old one in one step.
import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import { emptyState, parseState, serializeState } from "@gh-watch/core";
import type { State } from "@gh-watch/core";

export type Window = "24h" | "7d";

export interface Config {
  targets: string[];
  window: Window;
  extra: Record<string, unknown>;
}

export type Loaded = { ok: true; config: Config } | { ok: false; error: string };

export function isWindow(s: unknown): s is Window {
  return s === "24h" || s === "7d";
}

function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

// A broken config is the user's watch list, so it is reported and never overwritten.
export function loadConfig(path: string): Loaded {
  const text = readText(path);
  if (text === null) return { ok: true, config: { targets: [], window: "7d", extra: {} } };
  let data: unknown;
  try { data = JSON.parse(text); } catch (e) { data = undefined; }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: path + " is not a valid config file. Fix it or delete it." };
  }
  const extra = Object.assign({}, data) as Record<string, unknown>;
  const targets = Array.isArray(extra.targets) ? extra.targets.filter((t) => typeof t === "string") : [];
  const window = isWindow(extra.window) ? extra.window : "7d";
  delete extra.targets;
  delete extra.window;
  return { ok: true, config: { targets, window, extra } };
}

export function saveConfig(path: string, config: Config): void {
  const data = Object.assign({}, config.extra, { targets: config.targets, window: config.window });
  writeAtomic(path, JSON.stringify(data, null, 2) + "\n");
}

// The state is only a cache of numbers, so a broken file just starts over empty.
export function loadState(path: string, nowMs: number): State {
  const text = readText(path);
  return text === null ? emptyState() : parseState(text, nowMs);
}

export function saveState(path: string, state: State): void {
  writeAtomic(path, serializeState(state) + "\n");
}

function writeAtomic(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = path + "." + process.pid + ".tmp";
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}

// When the next refresh may start, and the request times a new run must keep its gaps from.
export interface Pacing {
  nextRefreshAtMs: number;
  keys: string[];
  lastRequestMs: number;
  lastSearchMs: number;
}

export function pacingPath(statePath: string): string {
  return statePath.replace(/state\.json$/, "pacing.json");
}

export function loadPacing(path: string): Pacing | null {
  const text = readText(path);
  if (text === null) return null;
  try {
    const p = JSON.parse(text);
    const nums = [p.nextRefreshAtMs, p.lastRequestMs, p.lastSearchMs];
    if (!nums.every((n) => Number.isFinite(n)) || !Array.isArray(p.keys)) return null;
    if (!p.keys.every((k: unknown) => typeof k === "string")) return null;
    return { nextRefreshAtMs: p.nextRefreshAtMs, keys: p.keys, lastRequestMs: p.lastRequestMs, lastSearchMs: p.lastSearchMs };
  } catch {
    return null;
  }
}

export function savePacing(path: string, pacing: Pacing): void {
  writeAtomic(path, JSON.stringify(pacing) + "\n");
}

// A lock older than this, or held by a process that is gone, was left by a run that died.
export const LOCK_STALE_MS = 15 * 60 * 1000;

// Makes sure only one gh-watch talks to GitHub at a time. Returns false if another one is.
export function takeLock(path: string, nowMs: number): boolean {
  mkdirSync(dirname(path), { recursive: true });
  for (let tries = 0; tries < 2; tries++) {
    try {
      const fd = openSync(path, "wx");
      writeSync(fd, JSON.stringify({ pid: process.pid, atMs: nowMs }));
      closeSync(fd);
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST" || !lockIsStale(path, nowMs)) return false;
      rmSync(path, { force: true });
    }
  }
  return false;
}

export function dropLock(path: string): void {
  rmSync(path, { force: true });
}

function lockIsStale(path: string, nowMs: number): boolean {
  const text = readText(path);
  if (text === null) return true;
  try {
    const lock = JSON.parse(text);
    return nowMs - lock.atMs > LOCK_STALE_MS || !processAlive(lock.pid);
  } catch {
    return true;
  }
}

function processAlive(pid: unknown): boolean {
  if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}
