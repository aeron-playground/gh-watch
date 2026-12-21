import { diffLines } from "./difflines.ts";

// One piece of the merge, as line ranges in our file and in their file.
interface Piece {
  take: "ours" | "theirs" | "clash" | "same"; // a clean change from one side, a conflict, or nothing to do
  i1: number; n1: number; i2: number; n2: number;
}

const sameLines = (a: string[], at: number, b: string[], bt: number, n: number) => {
  for (let i = 0; i < n; i++) if (a[at + i] !== b[bt + i]) return false;
  return true;
};

// Merges two versions of a file that both started from `base`.
export function merge3(base: string[], ours: string[], theirs: string[], oursName: string, theirsName: string): { lines: string[]; conflicts: number } {
  // Git's merges line up the files with the histogram diff, not the Myers diff that git diff shows.
  const A = diffLines(base, ours, "histogram"), B = diffLines(base, theirs, "histogram");
  let pieces: Piece[] = [];
  // A piece that touches the one before it joins it. Two different kinds joined make a conflict.
  const add = (take: Piece["take"], i1: number, n1: number, i2: number, n2: number) => {
    const last = pieces[pieces.length - 1];
    if (last && (i1 <= last.i1 + last.n1 || i2 <= last.i2 + last.n2)) {
      if (take !== last.take) last.take = "clash";
      last.n1 = i1 + n1 - last.i1;
      last.n2 = i2 + n2 - last.i2;
    } else pieces.push({ take, i1, n1, i2, n2 });
  };

  let x = 0, y = 0;
  while (x < A.length && y < B.length) {
    const p = A[x], q = B[y];
    // A change is alone when an unchanged base line sits between it and the other side's change.
    if (p.a + p.an < q.a) { add("ours", p.b, p.bn, q.b - q.a + p.a, p.an); x++; continue; }
    if (q.a + q.an < p.a) { add("theirs", p.b - p.a + q.a, q.an, q.b, q.bn); y++; continue; }
    const identical = p.a === q.a && p.an === q.an && p.bn === q.bn && sameLines(ours, p.b, theirs, q.b, p.bn);
    if (!identical) {
      // Widen both halves so they cover the same stretch of the base.
      const off = p.a - q.a, tail = off + p.an - q.an;
      let i1 = p.b, n1 = p.bn, i2 = q.b, n2 = q.bn;
      if (off > 0) { i1 -= off; n1 += off; } else { i2 += off; n2 -= off; }
      if (tail < 0) n1 -= tail; else n2 += tail;
      add("clash", i1, n1, i2, n2);
    }
    // The change that ends first is done. The longer one may still meet the next change.
    const endP = p.a + p.an, endQ = q.a + q.an;
    if (endP >= endQ) y++;
    if (endQ >= endP) x++;
  }
  for (; x < A.length; x++) { const p = A[x]; add("ours", p.b, p.bn, p.a + theirs.length - base.length, p.an); }
  for (; y < B.length; y++) { const q = B[y]; add("theirs", q.a + ours.length - base.length, q.an, q.b, q.bn); }

  // Inside a conflict, lines that are equal on both sides are not part of it.
  const narrowed: Piece[] = [];
  for (const m of pieces) {
    if (m.take !== "clash" || m.n1 === 0 || m.n2 === 0) { narrowed.push(m); continue; }
    const inner = diffLines(ours.slice(m.i1, m.i1 + m.n1), theirs.slice(m.i2, m.i2 + m.n2), "histogram");
    if (!inner.length) { narrowed.push({ ...m, take: "same" }); continue; }
    for (const e of inner) narrowed.push({ take: "clash", i1: m.i1 + e.a, n1: e.an, i2: m.i2 + e.b, n2: e.bn });
  }
  pieces = narrowed;

  // Two conflicts with 3 or fewer lines between them read better as one.
  for (let k = 0; k + 1 < pieces.length; ) {
    const m = pieces[k], next = pieces[k + 1];
    if (m.take !== "clash" || next.take !== "clash" || next.i1 - (m.i1 + m.n1) > 3) { k++; continue; }
    m.n1 = next.i1 + next.n1 - m.i1;
    m.n2 = next.i2 + next.n2 - m.i2;
    pieces.splice(k + 1, 1);
  }

  const lines: string[] = []; // built from our file, with their clean changes put in and conflicts marked
  let at = 0, conflicts = 0;
  for (const m of pieces) {
    if (m.take === "same") continue;
    for (; at < m.i1; at++) lines.push(ours[at]);
    if (m.take === "ours") lines.push(...ours.slice(m.i1, m.i1 + m.n1));
    else if (m.take === "theirs") lines.push(...theirs.slice(m.i2, m.i2 + m.n2));
    else {
      conflicts++;
      lines.push(`<<<<<<< ${oursName}`.trimEnd(), ...ours.slice(m.i1, m.i1 + m.n1), "=======", ...theirs.slice(m.i2, m.i2 + m.n2), `>>>>>>> ${theirsName}`.trimEnd());
    }
    at = m.i1 + m.n1;
  }
  for (; at < ours.length; at++) lines.push(ours[at]);
  return { lines, conflicts };
}

// Resolves every conflict block in a file's text by keeping our half, their half, or both.
export function pickSide(text: string, side: "ours" | "theirs" | "both"): string {
  const lines = text.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith("<<<<<<<")) { out.push(lines[i]); continue; }
    let mid = -1, end = -1;
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j].startsWith("<<<<<<<")) break;
      if (mid < 0 && lines[j] === "=======") mid = j;
      else if (mid >= 0 && lines[j].startsWith(">>>>>>>")) { end = j; break; }
    }
    // A block that is not complete is left as it is.
    if (end < 0) { out.push(lines[i]); continue; }
    if (side !== "theirs") out.push(...lines.slice(i + 1, mid));
    if (side !== "ours") out.push(...lines.slice(mid + 1, end));
    i = end;
  }
  return out.join("\n");
}
