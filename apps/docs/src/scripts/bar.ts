// The bar's clock, its theme button, and the number keys that change the workspace.
import { LIGHT, NAMES } from "../lib/look-names.ts";

const root = document.documentElement, bar = document.querySelector<HTMLElement>(".bar")!;
const button = bar.querySelector<HTMLElement>(".look")!, clock = bar.querySelector<HTMLElement>(".clock")!;
const bright = matchMedia("(prefers-color-scheme: light)");
const current = () => NAMES.find((l) => l.id === root.dataset.look) ?? NAMES[bright.matches ? 1 : 0];

function say() {
  const { id, name } = current();
  button.querySelector(".name")!.textContent = name;
  if (root.dataset.theme) root.dataset.theme = LIGHT.includes(id) ? "light" : "dark"; // the guide and the book
}
button.addEventListener("click", () => {
  const { id } = NAMES[(NAMES.indexOf(current()) + 1) % NAMES.length];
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
