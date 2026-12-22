// The lesson card: chapter bars, the step's words and buttons, and what just happened.
import { coachCard, progressHTML } from "./html.ts";
import { stepOf } from "./runner.ts";
import type { Store } from "./store.ts";

export interface Coach { draw(): boolean } // true when the focused button was replaced, so somebody must take the focus

export function createCoach(root: HTMLElement, store: Store): Coach {
  const bars = root.querySelector(".prog")!, body = root.querySelector(".cbody")!, said = root.querySelector(".said")!;
  let shown = body.innerHTML, spoken = "";
  return {
    draw() {
      const { play } = store, next = document.createElement("div");
      next.innerHTML = progressHTML(play);
      [...bars.children].forEach((bar, i) => { // keep the bars, so they can grow
        const to = next.children[i];
        bar.className = to.className;
        bar.toggleAttribute("aria-current", to.hasAttribute("aria-current"));
        bar.querySelector("i")!.style.transform = to.querySelector("i")!.style.transform;
      });
      const text = `Step ${play.step + 1}: ${stepOf(play).title}.${play.won === null ? "" : " Done."}`;
      if (text !== spoken) said.textContent = spoken = text;
      const html = coachCard(play);
      if (html === shown) return false;
      const lost = body.contains(document.activeElement);
      body.innerHTML = shown = html;
      return lost;
    },
  };
}
