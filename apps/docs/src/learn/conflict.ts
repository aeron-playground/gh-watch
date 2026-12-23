// A file in conflict: both sides, where they come from, and the buttons that keep one or both.
import { conflictBlocks, pickSide, splitLines, type Action, type Block } from "@gh-watch/git-sim/start";
import { esc } from "./html.ts";
import type { Now } from "./lesson.ts";

// Where the top and the bottom side come from, by what stopped.
const FROM: Record<string, [top: string, bottom: string]> = {
  merge: ["On your branch", "From the branch you merge"],
  rebase: ["Already there", "Your commit"],
  "cherry-pick": ["On your branch", "From the commit you copy"],
  revert: ["On your branch", "Before that commit"],
  stash: ["In your folder now", "From your stash"],
};

// What made this conflict. When git is done and the markers are still there, their last line tells.
function madeBy(n: Now, label: string): string {
  const r = n.v.repos.find((x) => x.place === "laptop"), id = /^>+ ([0-9a-f]{7}) \(/.exec(label)?.[1];
  if (r?.op) return r.op.kind;
  if (label.endsWith(" Stashed changes")) return "stash";
  return id && r?.commits.some((c) => c.mine && c.id.startsWith(id)) ? "rebase" : "merge";
}
// A rebase puts your commit on top of the others, so your words are at the bottom there.
const mineIsTop = (kind: string): boolean => kind !== "rebase";

// The file with both sides and their buttons, or null when it has no whole conflict.
export function conflictHTML(n: Now, text: string): string | null {
  const blocks = conflictBlocks(text), lines = splitLines(text), row = (i: number) => `<div data-line="${i}">${esc(lines[i]) || "&nbsp;"}</div>`;
  if (!blocks.length) return null;
  const rows = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, k) => row(from + k)).join("");
  let at = 0, html = "";
  blocks.forEach((b: Block, i) => {
    const kind = madeBy(n, lines[b.to]), [top, bottom] = FROM[kind], sides = mineIsTop(kind) ? ["mine", "theirs"] : ["theirs", "mine"], mid = b.from + b.top.length + 1;
    const mark = (line: number, cls: string, what: string, from = "") =>
      `<div class="mark ${cls}" data-line="${line}"><span>${esc(lines[line])}</span>${from ? `<small>${from}</small>` : ""}<button type="button" class="k-${cls}" data-keep="${i}:${what}"${blocks.length > 1 ? ` aria-label="Keep ${what}, conflict ${i + 1} of ${blocks.length}"` : ""}>Keep ${what}</button></div>`;
    const side = (cls: string, from: number, to: number) => `<div class="half ${cls}">${rows(from, to) || "<div><small>nothing here</small></div>"}</div>`;
    html += rows(at, b.from) + `<div class="clash">${mark(b.from, "top", sides[0], top)}${side("top", b.from + 1, mid)}${mark(mid, "both", "both")}${side("bottom", mid + 1, b.to)}${mark(b.to, "bottom", sides[1], bottom)}</div>`;
    at = b.to + 1;
  });
  return html + rows(at, lines.length);
}

// What a button does to the file. keep: the conflict's number and what to keep, like 0:mine.
export function keepAction(n: Now, path: string, keep: string): Action {
  const [i, what] = keep.split(":"), text = n.w.repos.laptop.work!.files[path], block = conflictBlocks(text)[Number(i)];
  const top = mineIsTop(madeBy(n, splitLines(text)[block.to])) ? "mine" : "theirs";
  return { type: "edit", path, text: pickSide(text, what === "both" ? "both" : what === top ? "ours" : "theirs", Number(i)) };
}
