// The bar's clock, its theme button, and the number keys that change the workspace.
import { LOOKS } from "../lib/looks.ts";

const root = document.documentElement, bar = document.querySelector<HTMLElement>(".bar")!;
const button = bar.querySelector<HTMLElement>(".look")!, clock = bar.querySelector<HTMLElement>(".clock")!;
const bright = matchMedia("(prefers-color-scheme: light)");
const current = () => LOOKS.find((l) => l.id === root.dataset.look) ?? LOOKS[bright.matches ? 1 : 0];

const say = () => { button.querySelector(".name")!.textContent = current().name; };
button.addEventListener("click", () => {
  const { id } = LOOKS[(LOOKS.indexOf(current()) + 1) % LOOKS.length];
  root.dataset.look = id;
  try { localStorage["gh-watch:look"] = id; } catch { /* a private window: the choice ends with this page */ }
  say();
});
bright.addEventListener("change", say);
say();

const tell = () => { clock.textContent = new Date().toLocaleString("en-GB", { weekday: "long", hour: "2-digit", minute: "2-digit" }).replace(/,? (at )?(?=\d)/, " "); };
tell();
setInterval(tell, 5000);

addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || (e.target as Element).matches("input, textarea")) return; // somebody types
  bar.querySelectorAll<HTMLAnchorElement>("nav a")[Number(e.key) - 1]?.click();
});
