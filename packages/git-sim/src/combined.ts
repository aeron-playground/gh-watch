// The diff of a file in conflict: both sides at once, with one column of signs for each side.
// Written from git's manual ("combined diff format") and from what git prints.
import { CONTEXT, diffLines, range, splitLines } from "./difflines.ts";

const TOP = 2, BOTTOM = 1, BOTH = 3;
const GAP = 2; // changes with at most this many equal lines between them count as one
interface Gone { text: string; had: number } // had: the sides that had this line
// One line of the result, and one more for the end: who misses it, and what went away just before it.
interface Slot { miss: number; gone: Gone[]; quiet: boolean } // quiet: the gone lines are counted, not printed

const sign = (who: number, mark: string): string => (who & TOP ? mark : " ") + (who & BOTTOM ? mark : " ");

// Two lists of gone lines as one. A line that both sides had is in it once.
function join(top: string[], bottom: string[]): Gone[] {
  const out: Gone[] = [];
  let i = 0;
  for (const e of diffLines(top, bottom)) {
    for (; i < e.a; i++) out.push({ text: top[i], had: BOTH });
    for (; i < e.a + e.an; i++) out.push({ text: top[i], had: TOP });
    for (const text of bottom.slice(e.b, e.b + e.bn)) out.push({ text, had: BOTTOM });
  }
  return [...out, ...top.slice(i).map((text) => ({ text, had: BOTH }))];
}

function slotsOf(top: string[], bottom: string[], now: string[]): Slot[] {
  const miss = [...now, ""].map(() => 0), lost = [top, bottom].map((side, s) => {
    const gone: string[][] = miss.map(() => []);
    for (const e of diffLines(side, now)) {
      gone[e.b] = side.slice(e.a, e.a + e.an);
      for (let k = e.b; k < e.b + e.bn; k++) miss[k] |= s ? BOTTOM : TOP;
    }
    return gone;
  });
  return miss.map((m, i) => ({ miss: m, gone: join(lost[0][i], lost[1][i]), quiet: false }));
}

// The stretches of changes that concern both sides. A change of one side alone is left out.
function partsOf(slots: Slot[]): [number, number][] {
  const parts: [number, number][] = [];
  for (let i = 0; i < slots.length; i++) {
    let end = i, who = 0;
    for (let k = i; k < slots.length && k - end <= GAP; k++) {
      const { miss, gone } = slots[k];
      if (!miss && !gone.length) { if (k === i) break; continue; }
      end = miss ? k + 1 : k; // a place where lines only went away has no line of its own
      who = gone.reduce((w, g) => w | g.had, who | miss);
    }
    if (who === BOTH) parts.push([i, end]);
    else for (const s of slots.slice(i, end + 1)) s.quiet = true;
    i = Math.max(i, end);
  }
  return parts;
}

// The nearest heading above a part, looked for below the part before it. Git takes 40 letters and drops the last one.
const heading = (lines: string[]): string => {
  const line = lines.filter((l) => /^[A-Za-z_$]/.test(l)).at(-1);
  return line ? ` ${line.slice(0, 40).trimEnd().slice(0, -1)}` : "";
};

// Everything from the first "@@@" line on. Empty when each change is one side's alone.
export function combinedDiff(top: string, bottom: string, now: string): string[] {
  const lines = splitLines(now), slots = slotsOf(splitLines(top), splitLines(bottom), lines), parts = partsOf(slots), out: string[] = [];
  const at = [0, 0]; // how far the two sides are read
  let i = 0;
  // Reads one line of the result, and gives back what to print for it.
  const read = (last: boolean): string[] => {
    const { miss, gone, quiet } = slots[i], shown = quiet ? [] : gone.map((g) => sign(g.had, "-") + g.text);
    if (last && quiet) return [];
    for (const had of [...gone.map((g) => g.had), ...(last ? [] : [BOTH & ~miss])]) { at[0] += had >> 1; at[1] += had & 1; }
    return last ? shown : [...shown, sign(miss, "+") + lines[i++]];
  };
  for (let g = 0; g < parts.length; g++) {
    const from = Math.max(parts[g][0] - CONTEXT, i), title = heading(lines.slice(i, from));
    while (g + 1 < parts.length && parts[g + 1][0] - parts[g][1] <= 2 * CONTEXT) g++;
    const to = Math.min(parts[g][1] + CONTEXT, lines.length), body: string[] = [];
    while (i < from) read(false);
    const [a, b] = at;
    while (i < to) body.push(...read(false));
    body.push(...read(true));
    out.push(`@@@ -${range(a, at[0] - a)} -${range(b, at[1] - b)} +${range(from, to - from)} @@@${title}`, ...body);
  }
  return out;
}
