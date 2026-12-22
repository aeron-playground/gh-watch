// The files on the laptop: which one is open, and what part of it you see.
import { write } from "./dom.ts";
import type { conflictHTML } from "./conflict.ts";
import { filesPanel } from "./html.ts";
import type { Now, Step } from "./lesson.ts";
import { now, stepOf } from "./runner.ts";
import { inConflict } from "./state.ts";
import type { Store } from "./store.ts";

export interface Files {
  draw(n: Now): boolean; // true when the focused button went away, so somebody must take the focus
  open(path: string): void;
  shown(): string; // the open file
  use(draw: typeof conflictHTML): void; // from now on, conflicts have buttons
}

export interface Ask { edit: Step["edit"]; torn: string[] } // the file a step wants fixed, and the files in conflict
// Which file to show: one that just began to need attention, or the one that is open.
export function toOpen(open: string, was: Ask, is: Ask): string {
  if (is.edit && is.edit !== was.edit) return is.edit.path;
  return is.torn.find((path) => !was.torn.includes(path)) ?? open;
}

export function createFiles(root: HTMLElement, store: Store): Files {
  let path = "README.md", asked: Ask = { edit: undefined, torn: [] };
  let conflict: typeof conflictHTML | undefined; // comes with the second download
  let shown = "", marked = new Set<string>(), clashes = 0; // the file on screen, its changed lines, and how many conflicts it has

  // Draws the panel, and keeps the scroll place and the focus. New changes scroll into view.
  function paint(n: Now): boolean {
    const side = root.querySelector<HTMLElement>("#laptop .side"), html = filesPanel(n, path, asked.edit, conflict);
    if (!side) return false; // nothing is cloned yet
    const top = side.querySelector(".doc")?.scrollTop ?? 0, active = side.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    side.hidden = !html;
    if (!write(side, html)) return false;
    const doc = side.querySelector<HTMLElement>(".doc");
    if (doc) {
      const fresh = [...doc.querySelectorAll<HTMLElement>(".fresh")], key = (el: HTMLElement) => `${el.dataset.line} ${el.textContent}`;
      const same = shown === path, news = same ? fresh.find((el) => !marked.has(key(el))) : fresh[0];
      const torn = doc.querySelectorAll<HTMLElement>(".clash"), clash = same && torn.length === clashes ? undefined : torn[0];
      const see = doc.querySelector<HTMLElement>('[data-a="fix"]') ?? clash ?? news, board = root.querySelector(".board")!;
      if (clash) board.scrollTop = board.scrollHeight; // the files are at the end of the board
      doc.scrollTop = same ? top : 0;
      if (see) {
        const a = see.getBoundingClientRect(), b = doc.getBoundingClientRect();
        if (a.top < b.top || a.bottom > b.bottom) doc.scrollTop += a.top - b.top - Math.max(0, (b.height - a.height) / 2); // a long part shows its start
      }
      marked = new Set(fresh.map(key));
      clashes = torn.length;
      shown = path;
    }
    if (!active) return false;
    const { file, drag, keep, edit } = active.dataset;
    const again = [...side.querySelectorAll<HTMLElement>("[data-file], [data-drag], [data-keep], [data-edit], .doc")].find((el) => (edit ? el.dataset.edit : keep ? el.dataset.keep : file ? el.dataset.file === file : drag ? el.dataset.drag === drag : active.matches(".doc") && el.matches(".doc")));
    again?.focus({ preventScroll: true });
    return !again;
  }

  return {
    draw(n) {
      const { play } = store, laptop = n.v.repos.find((r) => r.place === "laptop");
      const is: Ask = { edit: play.won === null ? stepOf(play).edit : undefined, torn: laptop?.files.filter(inConflict).map((f) => f.path) ?? [] };
      path = toOpen(path, asked, is);
      asked = is;
      return paint(n);
    },
    open(to) {
      path = to;
      paint(now(store.play));
    },
    shown: () => shown,
    use(draw) {
      if (conflict) return;
      conflict = draw;
      paint(now(store.play));
    },
  };
}
