// The lesson card: chapter bars, the step's words and buttons, and what just happened.
import { coachCard, progressHTML } from "./html.ts";
import { animate } from "./motion.ts";
import { stepOf } from "./runner.ts";
import type { Store } from "./store.ts";

export interface Coach { draw(): boolean } // true when the focused button was replaced, so somebody must take the focus

export function createCoach(root: HTMLElement, store: Store): Coach {
  const bars = root.querySelector(".prog")!, body = root.querySelector(".cbody")!, said = root.querySelector(".said")!;
  let shown = body.innerHTML, spoken = "", at = store.play.step, won = store.play.won !== null;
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
      next.innerHTML = coachCard(play);
      const off = next.querySelector(".off p")?.textContent;
      const text = `Step ${play.step + 1}: ${stepOf(play).title}.${play.won === null ? "" : " Done."}${off ? ` ${off}` : ""}`;
      if (text !== spoken) said.textContent = spoken = text;
      if (next.innerHTML === shown) return false; // compared as the browser writes it, so the first card can stay
      const lost = body.contains(document.activeElement);
      body.innerHTML = shown = next.innerHTML;
      const up = (el: Element, delay: number) => animate(el, [{ opacity: 0, translate: "0 10px" }, { opacity: 1, translate: "0 0" }], { duration: 380, delay, fill: "backwards" });
      if (play.step !== at) [...body.children].forEach((el, i) => up(el, i * 40)); // a new step comes in line by line
      else if (play.won !== null && !won) {
        for (const el of body.querySelectorAll(".won, .row")) up(el, 0);
        animate(body.querySelector(".won svg")!, [{ scale: 0 }, { scale: 1.4, offset: 0.6 }, { scale: 1 }], { duration: 480, delay: 120, fill: "backwards" });
      }
      at = play.step;
      won = play.won !== null;
      return lost;
    },
  };
}
