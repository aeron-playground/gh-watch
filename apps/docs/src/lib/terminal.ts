// What "gh watch" prints for the panel's targets, laid out as in apps/cli/src/view.ts.
import { startingTargets } from "../demo/data.ts";

const targets = startingTargets(0), width = Math.max(...targets.map((t) => t.label.length));
const line = (name: string, cells: readonly (string | number)[]) => name.padEnd(width) + cells.map((c) => "  " + String(c).padStart(6)).join("");

export const HEAD = line("", ["Opened", "Merged", "Issues"]);
export const ROWS = targets.map((t) => ({ text: line(t.label, t.counts["7d"]), fresh: t.plus.reduce((a, b) => a + b) }));
