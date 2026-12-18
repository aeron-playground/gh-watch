// Made-up repos, people and items. None of them are real projects.
import type { Counts, Item, Kind, Target } from "./state.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;

const item = (now: number, kind: Kind, n: number, title: string, who: string, ago: number, openedAgo = ago): Item =>
  ({ kind, n, title, who, atMs: now - ago, openedAtMs: now - openedAgo });

const target = (label: string, day: Counts, week: Counts, plus: Counts, next: number, items: Item[]): Target =>
  ({ key: label.toLowerCase(), label, counts: { "24h": day, "7d": week }, plus, next, items, open: false, checked: true });

// Mark seen was last pressed 4 hours ago, so only items newer than that count as new.
export function startingTargets(now: number): Target[] {
  return [
    { ...target("lumen-dev/lumen", [11, 6, 2], [38, 27, 9], [3, 0, 0], 2469, [
      item(now, "PR", 2468, "docs: add a quick start for new contributors", "ana-k", 3 * MIN),
      item(now, "PR", 2467, "add an owners file for the api module", "tobi-r", 50 * MIN),
      item(now, "PR", 2463, "fix(cache): stop a double write on retry", "sam-o", 3 * HOUR),
      item(now, "ISS", 2461, "router ignores proxy settings", "mei-l", 5 * HOUR),
    ]), open: true },
    target("nimbus/cli", [7, 5, 9], [21, 16, 30], [1, 0, 1], 813, [
      item(now, "PR", 812, "feat: add a --json flag to status", "kai-d", 12 * MIN),
      item(now, "ISS", 807, "config path is wrong on macOS", "ola-b", 2 * HOUR),
      item(now, "MRG", 801, "fix: retry on a slow network", "ana-k", 6 * HOUR, 20 * HOUR),
    ]),
    target("@ana-k in quill/editor", [2, 1, 1], [6, 4, 3], [0, 0, 0], 332, [
      item(now, "PR", 331, "keyboard shortcut for bold", "ana-k", 5 * HOUR),
      item(now, "ISS", 329, "paste loses the list indent", "ana-k", 8 * HOUR),
    ]),
    target("@you", [4, 3, 0], [12, 10, 1], [0, 0, 0], 89, [
      item(now, "PR", 88, "docs: fix a broken link", "you", 6 * HOUR),
      item(now, "MRG", 85, "feat: remember the last window", "you", 9 * HOUR, 22 * HOUR),
    ]),
  ];
}

export const HANDLES = ["rin-t", "dev-joe", "ola-b", "kai-d", "mei-l", "sam-o", "lee-w", "noor-a", "ana-k", "tobi-r"];

export const POOL: readonly [Kind, string][] = [
  ["PR", "fix: handle an empty config file"],
  ["PR", "docs: explain the 7 day window"],
  ["ISS", "crash when the list is empty"],
  ["PR", "feat: add a compact mode"],
  ["MRG", "fix: keep the scroll on reload"],
  ["PR", "test: cover the retry path"],
  ["ISS", "slow start with a cold cache"],
  ["PR", "chore: bump the build image"],
  ["ISS", "typo in the install guide"],
  ["PR", "refactor: split the parser in two"],
];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Numbers for a target the visitor typed. The same target always gets the same ones.
export function inventTarget(key: string, label: string, person: string, now: number): Target {
  const h = hash(key);
  // One person in one repo does less than a whole repo, or than that person everywhere.
  const small = label.includes(" in ");
  const opened = 1 + h % (small ? 3 : 14);
  const merged = (h >>> 4) % (opened + 1);
  const issues = (h >>> 8) % (small ? 3 : 8);
  const next = 100 + h % 800;
  const who = (i: number) => person || HANDLES[(h >>> i * 5) % HANDLES.length];
  const title = (kind: Kind) => {
    const titles = POOL.filter((p) => p[0] === kind);
    return titles[(h >>> 3) % titles.length][1];
  };
  const items = [item(now, "PR", next - 1, title("PR"), who(1), 5 * HOUR)];
  if (merged > 0) items.push(item(now, "MRG", next - 9, title("MRG"), who(2), 9 * HOUR, 21 * HOUR));
  else if (issues > 0) items.push(item(now, "ISS", next - 4, title("ISS"), who(3), 9 * HOUR));
  const week: Counts = [opened * 3 + 1, merged * 3 + h % 3, issues * 2 + 1];
  return { ...target(label, [opened, merged, issues], week, [0, 0, 0], next, items), key, checked: false };
}
