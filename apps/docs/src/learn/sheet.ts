// The terminal on a small screen: a sheet at the bottom, low or tall, that stays above the phone's keyboard.
export const SMALL = "(max-width: 920px)"; // the same width is in phone.css

export interface Sheet { tall(on: boolean, fit?: boolean): void } // fit: only as tall as the last command's lines. In a wide window nothing happens

// How much of the page a keyboard hides at the bottom.
export function keyboardRoom(page: number, seen: { height: number; offsetTop: number; scale: number }): number {
  const hidden = Math.round(page - seen.height - seen.offsetTop);
  return seen.scale > 1.01 || hidden < 60 ? 0 : hidden; // zoomed with two fingers, or only the browser's own bar
}

export function createSheet(root: HTMLElement): Sheet {
  const box = root.querySelector<HTMLElement>(".term")!, button = box.querySelector('[data-a="sheet"]')!, log = box.querySelector(".log")!;
  const small = matchMedia(SMALL), seen = window.visualViewport;
  let frame = 0;

  function tall(on: boolean, fit = false): void {
    on &&= small.matches;
    const cmd = fit && [...log.querySelectorAll(".cmdline")].at(-1);
    box.style.setProperty("--out", cmd ? `${log.lastElementChild!.getBoundingClientRect().bottom - cmd.getBoundingClientRect().top}px` : "100vh");
    box.classList.toggle("tall", on);
    button.textContent = on ? "Show less" : "Show more";
    log.scrollTop = log.scrollHeight;
  }
  function lift(): void {
    frame = 0;
    box.style.setProperty("--keys", `${keyboardRoom(document.documentElement.clientHeight, seen!)}px`);
    log.scrollTop = log.scrollHeight;
  }
  for (const type of ["resize", "scroll"]) seen?.addEventListener(type, () => { frame ||= requestAnimationFrame(lift); });
  small.addEventListener("change", () => tall(false));

  box.addEventListener("click", (e) => {
    const at = (e.target as Element).closest("button");
    if (at === button) tall(!box.matches(".tall"));
    else if (!at) tall(true);
  });
  box.addEventListener("input", () => tall(true));
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") tall(false); });
  const leave = (e: Event): void => { if (!box.contains(e.target as Node)) tall(false); };
  root.addEventListener("pointerdown", leave);
  root.addEventListener("focusin", leave);
  return { tall };
}
