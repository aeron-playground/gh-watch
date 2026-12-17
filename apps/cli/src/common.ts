// What every command shares: the outside world (Io), file paths, messages and the watch list.
import { MAX_TARGETS, parseTarget } from "@gh-watch/core";
import type { Target, TargetError } from "@gh-watch/core";
import type { Transport } from "@gh-watch/github";
import type { AuthIo } from "./auth.ts";
import { loadConfig } from "./store.ts";
import type { Config } from "./store.ts";

export interface Io extends AuthIo {
  argv: string[];
  platform: string;
  home: string;
  isTTY: boolean;
  stdout(text: string): void;
  transport: Transport;
}

export interface Paths {
  config: string;
  state: string;
}

export function usage(io: Io, message: string): number {
  io.stderr("gh-watch: " + message + ". Run gh-watch --help.\n");
  return 2;
}

export function fail(io: Io, message: string): number {
  io.stderr("gh-watch: " + message + "\n");
  return 1;
}

// Loads the config or prints why it cannot; null means the command must stop.
export function readConfig(io: Io, paths: Paths): Config | null {
  const loaded = loadConfig(paths.config);
  if (loaded.ok) return loaded.config;
  fail(io, loaded.error);
  return null;
}

export function targetError(text: string, error: TargetError | "duplicate" | "limit"): string {
  if (error === "duplicate") return "Already watching " + text + ".";
  if (error === "limit") return "You can watch up to " + MAX_TARGETS + " targets. Remove one first.";
  if (error === "user") return "\"" + text + "\" is not a valid GitHub login.";
  if (error === "repo") return "\"" + text + "\" is not a valid owner/repo.";
  return "Cannot read \"" + text + "\". Use owner/repo, @login, or \"@login in owner/repo\".";
}

// The saved list as targets, skipping broken or repeated entries like the plugin does.
export function watchedTargets(list: string[]): Target[] {
  const out: Target[] = [];
  const keys: Record<string, boolean> = {};
  for (const text of list) {
    const parsed = parseTarget(text);
    if (!parsed.ok || keys[parsed.target.key] || out.length >= MAX_TARGETS) continue;
    keys[parsed.target.key] = true;
    out.push(parsed.target);
  }
  return out;
}
