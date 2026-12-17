// Reads the command line and runs one command. Returns the exit code.
import { addTarget, parseTarget, removeTarget } from "@gh-watch/core";
import { groupTargets, parse } from "./args.ts";
import type { Args } from "./args.ts";
import { fail, readConfig, targetError, usage } from "./common.ts";
import type { Io, Paths } from "./common.ts";
import { configPath, statePath } from "./paths.ts";
import { isWindow, saveConfig } from "./store.ts";
import type { Config } from "./store.ts";
import { items, seen, show, status } from "./view.ts";

export type { Io } from "./common.ts";

declare const __VERSION__: string | undefined;
export const VERSION = typeof __VERSION__ === "string" ? __VERSION__ : "0.0.0-dev";

export const HELP = `gh-watch: new PRs and issues for the GitHub repos and people you watch.

Usage:
  gh-watch [show]             Update if due, then show the counts
  gh-watch items <target>     Newest PRs and issues for one target
  gh-watch add <target>...    Watch a repo, a person, or a person in a repo
  gh-watch remove <target>... Stop watching
  gh-watch list               Show the watch list
  gh-watch seen               Mark everything seen, so "new" counts start now
  gh-watch window [24h|7d]    Show or set the default time window
  gh-watch status             Login, rate limit and file locations

Targets:
  owner/repo   @login   "@login in owner/repo"

Options:
  -w, --window 24h|7d  Time window for this run
      --offline        Do not contact GitHub; show the saved numbers
      --json           Print JSON
  -n, --count <n>      How many items to list (default 20)
  -h, --help           Show this help
  -v, --version        Show the version

Login: GH_TOKEN or GITHUB_TOKEN, else your gh login, else none
(5,000 requests an hour with a login, 60 without).
`;

export async function main(io: Io): Promise<number> {
  const parsed = parse(io.argv);
  if (!parsed.ok) return usage(io, parsed.error);
  const args = parsed.args;
  if (args.help) { io.stdout(HELP); return 0; }
  if (args.version) { io.stdout(VERSION + "\n"); return 0; }
  const paths = { config: configPath(io.env, io.platform, io.home), state: statePath(io.env, io.platform, io.home) };
  switch (args.command) {
    case "add": return add(io, paths, args);
    case "remove": return remove(io, paths, args);
    case "list": return list(io, paths, args);
    case "window": return setWindow(io, paths, args);
    case "show": return show(io, paths, args);
    case "items": return items(io, paths, args);
    case "seen": return seen(io, paths);
    case "status": return status(io, paths, args);
    default: return usage(io, "unknown command \"" + args.command + "\"");
  }
}

function add(io: Io, paths: Paths, args: Args): number {
  const texts = groupTargets(args.words);
  if (texts.length === 0) return usage(io, "add needs a target");
  const config = readConfig(io, paths);
  if (!config) return 1;
  let code = 0;
  let changed = false;
  for (const text of texts) {
    const added = addTarget(config.targets, text);
    if (!added.ok) { code = fail(io, targetError(text, added.error)); continue; }
    config.targets = added.list;
    changed = true;
    io.stdout("Watching " + config.targets[config.targets.length - 1] + ".\n");
  }
  if (changed) saveConfig(paths.config, config);
  return code;
}

function remove(io: Io, paths: Paths, args: Args): number {
  const texts = groupTargets(args.words);
  if (texts.length === 0) return usage(io, "remove needs a target");
  const config = readConfig(io, paths);
  if (!config) return 1;
  let code = 0;
  let changed = false;
  for (const text of texts) {
    const parsed = parseTarget(text);
    if (!parsed.ok) { code = fail(io, targetError(text, parsed.error)); continue; }
    const next = removeTarget(config.targets, parsed.target.key);
    if (next.length === config.targets.length) { code = fail(io, "Not watching " + text + "."); continue; }
    config.targets = next;
    changed = true;
    io.stdout("Stopped watching " + text + ".\n");
  }
  if (changed) saveConfig(paths.config, config);
  return code;
}

function list(io: Io, paths: Paths, args: Args): number {
  const config = readConfig(io, paths);
  if (!config) return 1;
  if (args.json) { io.stdout(JSON.stringify(config.targets) + "\n"); return 0; }
  if (config.targets.length === 0) {
    io.stdout("Not watching anything yet. Add one with: gh-watch add owner/repo\n");
    return 0;
  }
  io.stdout(config.targets.join("\n") + "\n");
  return 0;
}

function setWindow(io: Io, paths: Paths, args: Args): number {
  if (args.words.length > 1 || (args.words.length === 1 && !isWindow(args.words[0]))) {
    return usage(io, "window must be 24h or 7d");
  }
  const config = readConfig(io, paths);
  if (!config) return 1;
  if (args.words.length === 0) { io.stdout(config.window + "\n"); return 0; }
  config.window = args.words[0] as Config["window"];
  saveConfig(paths.config, config);
  return 0;
}
