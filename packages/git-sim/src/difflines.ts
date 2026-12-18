// The line diff: which lines changed between two versions. Written from the published Myers method.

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

// Slides each block of changed lines down past identical lines, and lines it up with the other file's block when it can.
function settle(lines: string[], changed: Uint8Array, other: Uint8Array): void {
  const n = lines.length;
  const after: number[] = [0]; // after[u] = the place in the other file right after u unchanged lines
  for (let j = 0; j < other.length; j++) if (!other[j]) after.push(j + 1);
  const lined = (u: number) => after[u] < other.length && other[after[u]] === 1;
  let i = 0, u = 0;
  while (i < n) {
    if (!changed[i]) { i++; u++; continue; }
    let s = i, e = i;
    while (e < n && changed[e]) e++;
    let size: number, best: number, top: number;
    do {
      size = e - s;
      while (s > 0 && lines[s - 1] === lines[e - 1]) {
        changed[--s] = 1; changed[--e] = 0; u--;
        while (s > 0 && changed[s - 1]) s--;
      }
      top = e;
      best = lined(u) ? e : -1;
      while (e < n && lines[s] === lines[e]) {
        changed[s++] = 0; changed[e++] = 1; u++;
        while (e < n && changed[e]) e++;
        if (lined(u)) best = e;
      }
    } while (size !== e - s);
    if (e !== top && best !== -1) while (e > best) { changed[--s] = 1; changed[--e] = 0; u--; }
    i = e;
  }
}

export function diffLines(a: string[], b: string[]): Edit[] {
  const n = a.length, m = b.length;
  let pre = 0;
  while (pre < n && pre < m && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < n - pre && suf < m - pre && a[n - 1 - suf] === b[m - 1 - suf]) suf++;
  const gone = new Uint8Array(n), came = new Uint8Array(m);
  myers(a, pre, n - suf, b, pre, m - suf, gone, came);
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

const CONTEXT = 3;
const range = (start: number, count: number) => (count === 0 ? `${start},0` : count === 1 ? `${start + 1}` : `${start + 1},${count}`);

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
