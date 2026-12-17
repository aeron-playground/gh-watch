// The CLI's two files. Writes go to a temp file first, then replace the old one in one step.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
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
