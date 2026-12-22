// The parts of the page that can come a moment later: menus, tooltips, shows and the arrow.
import { createArrow, type Arrow } from "./arrow.ts";
import type { Board } from "./board.ts";
import { menuFor, type Choice } from "./choices.ts";
import { spotOf } from "./drag.ts";
import { createEffects, type Effects } from "./effects.ts";
import type { Now, Step } from "./lesson.ts";
import { createMenu, type Menu } from "./menu.ts";
import { createTips, type Tips } from "./tips.ts";

export interface Extras extends Effects { tips: Tips; menu: Menu; arrow: Arrow }
interface Page {
  board: Board;
  now(): Now;
  asked(): Step | null;
  wanted(): { what: string; onto: string } | null;
  pick(c: Choice): void;
}

export function createExtras(root: HTMLElement, page: Page): Extras {
  const arrow = createArrow(root, () => {
    const want = root.matches(".dragging") ? null : page.wanted();
    const from = want && root.querySelector(`.board [data-drag="${want.what}"]`), to = want && spotOf(root, want.onto);
    return from && to ? [from, to] : null;
  });
  arrow.soon();
  return {
    ...createEffects(root, page.board),
    tips: createTips(root),
    menu: createMenu(root, { choices: (what) => menuFor(page.now(), what, page.asked()), pick: page.pick }),
    arrow,
  };
}
