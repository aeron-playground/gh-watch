// The row under the input: what the typed line would do, before Enter.
import { describe } from "@gh-watch/git-sim/help";
import type { World } from "@gh-watch/git-sim/start";

const WAIT = 80; // ms after the last key, so fast typing asks only once

export function createExplain(root: HTMLElement, world: () => World): { update(line: string): void } {
  const row = root.querySelector<HTMLElement>("#tells")!;
  let timer = 0;
  const say = (text: string) => { row.textContent = row.title = text; }; // the title shows a long sentence in full
  return {
    update(line) {
      clearTimeout(timer);
      if (line.trim()) timer = window.setTimeout(() => say(describe(world(), line) ?? ""), WAIT);
      else say("");
    },
  };
}
