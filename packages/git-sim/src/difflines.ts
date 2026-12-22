// The line diff: which lines changed. Written from the published Myers and histogram methods.

export function splitLines(text: string): string[] {
  if (text === "") return [];
  return (text.endsWith("\n") ? text.slice(0, -1) : text).split("\n");
}

// Old lines [a, a+an) become new lines [b, b+bn). Both are 0-based.
export interface Edit { a: number; an: number; b: number; bn: number }

// Marks the changed lines of a[a0..a1) and b[b0..b1) with a shortest edit script.
function myers(a: string[], a0: number, a1: number, b: string[], b0: number, b1: number, gone: Uint8Array, came: Uint8Array): void {
  const n = a1 - a0, m = b1 - b0;
  if (n === 0) { came.fill(1, b0, b1); return; }
  if (m === 0) { gone.fill(1, a0, a1); return; }
  const max = n + m, off = max + 1;
  const v = new Int32Array(2 * max + 3).fill(-1); // v[off + k] = furthest x on diagonal k, or -1
  const snaps: Int32Array[] = [];
  const downs: Uint8Array[] = [];
  let x = 0;
  while (x < n && x < m && a[a0 + x] === b[b0 + x]) x++;
  v[off] = x;
  let d = 0, endK = 0;
  if (!(x >= n && x >= m)) {
    search: for (d = 1; d <= max; d++) {
      snaps.push(v.slice(off - d + 1, off + d)); // the row for d - 1
      const down = new Uint8Array(d + 1);
      const next = new Int32Array(2 * d + 1).fill(-1);
      const prev = snaps[d - 1];
      const at = (k: number) => (k < -(d - 1) || k > d - 1 ? -1 : prev[k + d - 1]);
      for (let k = -d; k <= d; k += 2) {
        if (k < -m || k > n) continue;
        const left = at(k - 1), up = at(k + 1);
        const byRight = left >= 0 && left < n ? left + 1 : -1; // one old line removed
        const byDown = up >= 0 && up - k <= m ? up : -1;       // one new line added
        if (byRight < 0 && byDown < 0) continue;
        const goDown = byDown >= byRight;
        let px = goDown ? byDown : byRight, py = px - k;
        while (px < n && py < m && a[a0 + px] === b[b0 + py]) { px++; py++; }
        next[k + d] = px;
        down[(k + d) >> 1] = goDown ? 1 : 0;
        if (px >= n && py >= m) { downs.push(down); for (let i = 0; i < next.length; i++) v[off - d + i] = next[i]; endK = k; break search; }
      }
      downs.push(down);
      for (let i = 0; i < next.length; i++) v[off - d + i] = next[i];
    }
  }
  // Walk back from the end and mark each step.
  let k = endK;
  for (; d > 0; d--) {
    const goDown = downs[d - 1][(k + d) >> 1] === 1;
    const pk = goDown ? k + 1 : k - 1;
    const px = snaps[d - 1][pk + d - 1];
    if (goDown) came[b0 + px - pk] = 1; else gone[a0 + px] = 1;
    k = pk;
  }
}

// Slides each changed block down past equal lines, to line up with the other file's block when it can.
function settle(lines: string[], changed: Uint8Array, other: Uint8Array): void {
  const n = lines.length, gap = [0]; // gap[u] is 1 when the other file changes lines after its u-th unchanged line
  for (const flag of other) if (flag) gap[gap.length - 1] = 1; else gap.push(0);
  let start = 0, end = 0, u = 0; // u counts the unchanged lines above the block
  for (;;) {
    while (start < n && !changed[start]) { start++; u++; }
    if (start === n) return;
    for (end = start; end < n && changed[end]; ) end++;
    let size, lined;
    do {
      size = end - start;
      while (start > 0 && lines[start - 1] === lines[end - 1]) {
        changed[--start] = 1; changed[--end] = 0; u--;
        while (start > 0 && changed[start - 1]) start--; // joins the block above
      }
      lined = gap[u] ? end : -1;
      while (end < n && lines[start] === lines[end]) {
        changed[start++] = 0; changed[end++] = 1; u++;
        while (end < n && changed[end]) end++; // joins the block below
        if (gap[u]) lined = end;
      }
    } while (end - start !== size); // a block that grew looks again from the top
    while (lined >= 0 && end > lined) { changed[--start] = 1; changed[--end] = 0; u--; }
    start = end;
  }
}

const OFTEN = 64; // a line seen more often than this in the old part is never an anchor

// Marks changed lines of a[a0..a1) and b[b0..b1): keeps the rarest common run, then does each side.
function histogram(a: string[], a0: number, a1: number, b: string[], b0: number, b1: number, gone: Uint8Array, came: Uint8Array): void {
  for (;;) {
    if (a0 === a1) { came.fill(1, b0, b1); return; }
    if (b0 === b1) { gone.fill(1, a0, a1); return; }
    const where = new Map<string, number[]>(); // each old line and where it sits, counted in this part only
    for (let i = a0; i < a1; i++) { const at = where.get(a[i]); if (at) at.push(i); else where.set(a[i], [i]); }
    let bi = 0, bj = 0, bn = 0, low = OFTEN, common = false;
    for (let j = b0; j < b1; ) {
      const at = where.get(b[j]);
      let next = j + 1;
      if (at) common = true;
      if (at && at.length <= low) { // a line seen more often than the best run's rarest line cannot win
        for (const i of at) {
          let s = 0, e = 1;
          while (i - s > a0 && j - s > b0 && a[i - s - 1] === b[j - s - 1]) s++;
          while (i + e < a1 && j + e < b1 && a[i + e] === b[j + e]) e++;
          let rare = at.length;
          for (let k = i - s; k < i + e; k++) rare = Math.min(rare, where.get(a[k])!.length);
          // Rarer wins, then longer. On a full tie the run met first stays.
          if (!bn || rare < low || (rare === low && s + e > bn)) { bi = i - s; bj = j - s; bn = s + e; low = rare; }
          next = Math.max(next, j + e);
        }
      }
      j = next;
    }
    if (!bn) {
      if (common) myers(a, a0, a1, b, b0, b1, gone, came); // only very common lines are shared
      else { gone.fill(1, a0, a1); came.fill(1, b0, b1); }
      return;
    }
    histogram(a, a0, bi, b, b0, bj, gone, came);
    a0 = bi + bn; b0 = bj + bn; // the part after the run is done by the next turn of the loop
  }
}

// Old lines a become new lines b. Merges use "histogram" like git does, plain diffs use Myers.
export function diffLines(a: string[], b: string[], method: "myers" | "histogram" = "myers"): Edit[] {
  const n = a.length, m = b.length;
  const gone = new Uint8Array(n), came = new Uint8Array(m);
  if (method === "histogram") histogram(a, 0, n, b, 0, m, gone, came);
  else {
    let pre = 0;
    while (pre < n && pre < m && a[pre] === b[pre]) pre++;
    let suf = 0;
    while (suf < n - pre && suf < m - pre && a[n - 1 - suf] === b[m - 1 - suf]) suf++;
    myers(a, pre, n - suf, b, pre, m - suf, gone, came);
  }
  settle(a, gone, came);
  settle(b, came, gone);
  const edits: Edit[] = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && !gone[i] && !came[j]) { i++; j++; continue; }
    const e: Edit = { a: i, an: 0, b: j, bn: 0 };
    while (i < n && gone[i]) { i++; e.an++; }
    while (j < m && came[j]) { j++; e.bn++; }
    if (!e.an && !e.bn) break; // cannot happen on a correct script
    edits.push(e);
  }
  return edits;
}

export const CONTEXT = 3;
export const range = (start: number, count: number) => (count === 0 ? `${start},0` : count === 1 ? `${start + 1}` : `${start + 1},${count}`);

// Git shows the nearest earlier line that starts like a heading or a function, cut to 80 bytes.
function sectionLine(a: string[], before: number): string {
  for (let i = before - 1; i >= 0; i--) {
    if (!/^[A-Za-z_$]/.test(a[i])) continue;
    let text = a[i], bytes = 0, cut = 0;
    for (const ch of text) {
      const code = ch.codePointAt(0)!;
      const size = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
      if (bytes + size > 80) break;
      bytes += size; cut += ch.length;
    }
    text = text.slice(0, cut).replace(/[ \t\r\f\v]+$/, "");
    return text ? " " + text : "";
  }
  return "";
}

// The unified diff from the first "@@" line on, with 3 lines of context.
export function hunkText(a: string[], b: string[]): string[] {
  const edits = diffLines(a, b);
  const out: string[] = [];
  for (let g = 0; g < edits.length; ) {
    let h = g;
    while (h + 1 < edits.length && edits[h + 1].a - (edits[h].a + edits[h].an) <= 2 * CONTEXT) h++;
    const first = edits[g], last = edits[h];
    const s1 = Math.max(first.a - CONTEXT, 0), e1 = Math.min(last.a + last.an + CONTEXT, a.length);
    const s2 = first.b - (first.a - s1), e2 = last.b + last.bn + (e1 - (last.a + last.an));
    out.push(`@@ -${range(s1, e1 - s1)} +${range(s2, e2 - s2)} @@${sectionLine(a, s1)}`);
    let at = s1;
    for (let k = g; k <= h; k++) {
      const e = edits[k];
      for (; at < e.a; at++) out.push(" " + a[at]);
      for (let i = 0; i < e.an; i++) out.push("-" + a[e.a + i]);
      for (let i = 0; i < e.bn; i++) out.push("+" + b[e.b + i]);
      at = e.a + e.an;
    }
    for (; at < e1; at++) out.push(" " + a[at]);
    g = h + 1;
  }
  return out;
}

// Lines added and removed between two versions of a file. null means the file is not there.
export function counts(a: string | null, b: string | null): { added: number; removed: number } {
  let added = 0, removed = 0;
  for (const e of diffLines(splitLines(a ?? ""), splitLines(b ?? ""))) { added += e.bn; removed += e.an; }
  return { added, removed };
}
