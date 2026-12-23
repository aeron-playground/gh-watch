// The terminal on a small screen: a sheet at the bottom, low or tall, that stays above the phone's keyboard.
export const SMALL = "(max-width: 920px), (max-width: 1050px) and (max-height: 480px)"; // the same as in phone.css. The second part is a large phone on its side
const PAD = 17; // px of empty space above and below the lines

export interface Sheet {
  tall(on: boolean, fit?: boolean): void; // fit: only as tall as the last command's lines. In a wide window nothing happens
  moved?(): void; // called when its upper edge is at another place
}

// How much of the page a keyboard hides at the bottom.
export function keyboardRoom(page: number, seen: { height: number; offsetTop: number; scale: number }): number {
  const hidden = Math.round(page - seen.height - seen.offsetTop);
  return seen.scale > 1.01 || hidden < 60 ? 0 : hidden; // zoomed with two fingers, or only the browser's own bar
}

export function createSheet(root: HTMLElement): Sheet {
  const box = root.querySelector<HTMLElement>(".term")!, button = box.querySelector('[data-a="sheet"]')!, log = box.querySelector(".log")!;
  const small = matchMedia(SMALL), seen = window.visualViewport;
  const sheet: Sheet = { tall };
  let frame = 0, free = 0; // free: how much of the screen's height is left, in px

  function tall(on: boolean, fit = false): void {
    if (!small.matches) return box.classList.remove("tall");
    if (on === box.matches(".tall") && !fit) return; // the output stays where the learner scrolled it
    box.classList.toggle("tall", on);
    const cmd = fit && [...log.querySelectorAll(".cmdline")].at(-1); // measured when it is open, because a phone on its side hides it before
    box.style.setProperty("--out", "100vh");
    const lines = cmd ? log.lastElementChild!.getBoundingClientRect().bottom - cmd.getBoundingClientRect().top + PAD : 0;
    if (cmd) box.style.setProperty("--out", `${lines + box.offsetHeight - log.clientHeight}px`); // the lines, and all that stands around them
    button.textContent = on ? "Show less" : "Show more";
    log.scrollTop = log.scrollHeight;
    sheet.moved?.();
  }
  function lift(): void {
    frame = 0;
    const page = document.documentElement.clientHeight, keys = keyboardRoom(page, seen!);
    if (!small.matches || page - keys === free) return;
    free = page - keys;
    box.style.setProperty("--keys", `${keys}px`);
    box.dataset.room = free < 260 ? "none" : free < 420 ? "little" : "";
    log.scrollTop = log.scrollHeight;
    sheet.moved?.();
  }
  for (const type of ["resize", "scroll"]) seen?.addEventListener(type, () => { frame ||= requestAnimationFrame(lift); });
  small.addEventListener("change", () => { tall(false); lift(); });
  if (seen) lift();

  box.addEventListener("click", (e) => {
    const at = (e.target as Element).closest("button");
    if (at === button) tall(!box.matches(".tall"));
    else if (!at) tall(true);
  });
  box.addEventListener("input", () => tall(true));
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") tall(false); });
  const leave = (e: Event): void => { if (!(e.target as Element).closest(".term, .away .news")) tall(false); }; // the docked words stand on it: they would move away under the finger
  root.addEventListener("pointerdown", leave);
  root.addEventListener("focusin", leave);
  return sheet;
}
