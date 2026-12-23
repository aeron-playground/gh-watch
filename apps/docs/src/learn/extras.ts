// The parts of the page that can come a moment later: dragging, menus, tooltips, arrow keys, shows and the arrow.
import type { Action, Result } from "@gh-watch/git-sim/start";
import { createArrow } from "./arrow.ts";
import type { Board } from "./board.ts";
import { menuFor } from "./choices.ts";
import { keepAction } from "./conflict.ts";
import { createDrag, spotOf } from "./drag.ts";
import { createEdit } from "./edit.ts";
import { createEffects } from "./effects.ts";
import { createExplain } from "./explain.ts";
import type { Now, Step } from "./lesson.ts";
import { createMenu } from "./menu.ts";
import { dropCommand, hasMarks } from "./moves.ts";
import { named } from "./runner.ts";
import { createSteps } from "./steps.ts";
import type { Change } from "./store.ts";
import { createTips } from "./tips.ts";

export interface Extras {
  before(c: Change): () => void; // closes what is open, looks at the old picture, and gives back the show for the new one
  touch(el: HTMLElement): void; // a press on something of the board: what it does, its menu, or else its tooltip
  finale(): void;
  typed(line: string): void; // says what this line would do
}
interface Page {
  board: Board;
  now(): Now;
  asked(): Step | null; // the step, while it still wants something
  run(line: string): void;
  act(a: Action): Result;
  stop(): void; // ends a Show me that still types
  focus(): void; // back to the terminal
  file(): string; // the open file
  fill(line: string): void;
  say(text: string): void; // a note in the terminal
}

export function createExtras(root: HTMLElement, page: Page): Extras {
  // What the step wants dragged, and where to.
  function wanted(): { what: string; onto: string } | null {
    const d = page.asked()?.drag, { branch } = page.now();
    return d ? { what: named(d.what, branch), onto: named(d.onto, branch) } : null;
  }
  const effects = createEffects(root, page.board), tips = createTips(root, page.now), steps = createSteps(root);
  const menu = createMenu(root, { choices: (what) => menuFor(page.now(), what, page.asked()), pick: (c) => (c.fill ? page.fill : page.run)(c.command) });
  const coarse = matchMedia("(pointer: coarse)");
  const arrow = createArrow(root, () => {
    const want = root.matches(".dragging") ? null : wanted();
    const from = want && root.querySelector(`.board [data-drag="${want.what}"]`), to = want && spotOf(root, want.onto);
    return from && to && !(coarse.matches && from.matches(".who")) ? [from, to] : null; // a finger on a block scrolls the page
  });
  const drag = createDrag(root, {
    command: (what, onto) => dropCommand(page.now(), page.asked(), what, onto),
    best(what) {
      const want = wanted();
      return want?.what === what ? want.onto : null;
    },
    begin() { tips.hide(); arrow.hide(); },
    drop: page.run,
    missed(what, onto) {
      const path = /^file:(.*)$/.exec(what)?.[1];
      if (path && onto === "staged" && hasMarks(page.now(), path)) page.say(`${path} still has marker lines. Press a Keep button, or Edit, first.`);
      arrow.soon();
    },
  });
  const edit = createEdit(root, { save: (path, text) => page.act({ type: "edit", path, text }), saved: page.focus });
  arrow.soon();
  steps.refresh();
  return {
    before(c) {
      drag.cancel();
      menu.close();
      tips.hide();
      arrow.hide();
      const show = effects.before(c);
      return () => { steps.refresh(); show(); arrow.soon(); };
    },
    touch(el) {
      const { keep, drag: thing, edit: path } = el.dataset;
      if (path) { page.stop(); edit.open(path, page.now().w.repos.laptop.work!.files[path]); }
      else if (keep) page.act(keepAction(page.now(), page.file(), keep));
      else if (!thing || !menu.open(el)) tips.show(el);
    },
    finale: effects.finale,
    typed: createExplain(root, () => page.now().w).update,
  };
}
