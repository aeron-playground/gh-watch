// A small seeded random source, so a failing case can be run again from its seed.
export function rng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n) => Math.floor(next() * n);
  return { next, int, pick: (list) => list[int(list.length)] };
}

let serial = 0;

// Replaces, inserts or deletes whole lines. Every new line is unique and has letters.
export function clearEdits(r, lines, howMany, tag) {
  const out = [...lines];
  for (let i = 0; i < howMany; i++) {
    const fresh = () => `${tag} wrote line ${++serial}`;
    const kind = out.length ? r.pick(["replace", "replace", "insert", "delete"]) : "insert";
    const at = r.int(out.length + (kind === "insert" ? 1 : 0));
    if (kind === "replace") out.splice(at, 1 + r.int(Math.min(3, out.length - at)), fresh());
    else if (kind === "insert") out.splice(at, 0, ...Array.from({ length: 1 + r.int(3) }, fresh));
    else out.splice(at, 1 + r.int(Math.min(3, out.length - at)));
  }
  return out;
}
