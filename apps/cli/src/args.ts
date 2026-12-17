// Turns the command line into a command, its words and its options.
import { parseArgs } from "node:util";
import { isWindow } from "./store.ts";
import type { Window } from "./store.ts";

export interface Args {
  command: string;
  words: string[];
  window: Window | null;
  offline: boolean;
  json: boolean;
  count: number;
  help: boolean;
  version: boolean;
}

export type Parsed = { ok: true; args: Args } | { ok: false; error: string };

export function parse(argv: string[]): Parsed {
  let values: Record<string, string | boolean | undefined>;
  let positionals: string[];
  try {
    ({ values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: {
        window: { type: "string", short: "w" },
        offline: { type: "boolean" },
        json: { type: "boolean" },
        count: { type: "string", short: "n" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" }
      }
    }));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "cannot read the options" };
  }
  if (values.window !== undefined && !isWindow(values.window)) return { ok: false, error: "--window must be 24h or 7d" };
  const count = values.count === undefined ? 20 : Number(values.count);
  if (!Number.isInteger(count) || count < 1 || count > 100) return { ok: false, error: "-n must be a number from 1 to 100" };
  return { ok: true, args: {
    command: positionals.length > 0 ? positionals[0] : "show",
    words: positionals.slice(1),
    window: isWindow(values.window) ? values.window : null,
    offline: values.offline === true,
    json: values.json === true,
    count,
    help: values.help === true,
    version: values.version === true
  } };
}

// "@login in owner/repo" arrives as three words when typed without quotes.
export function groupTargets(words: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (words[i].startsWith("@") && words[i + 1] === "in" && i + 2 < words.length) {
      out.push(words[i] + " in " + words[i + 2]);
      i += 2;
    } else {
      out.push(words[i]);
    }
  }
  return out;
}
