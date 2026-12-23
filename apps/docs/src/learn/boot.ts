// The page's only script. It loads the lesson and the app when the browser is idle, or at a touch.
import type { Course } from "./lesson.ts";

export interface Early { lines: string[]; pressed(same: boolean): HTMLElement | null | undefined } // same: the page still shows what the visitor saw

// Each page brings its own lesson, so no page loads the words of another one.
export function boot(load: () => Promise<Course>): void {
  const root = document.getElementById("learn")!, log = root.querySelector(".log")!, input = root.querySelector<HTMLInputElement>("#in")!;

  // What the visitor does before the app is here. The app does it as soon as it can.
  const lines: string[] = [], rows: HTMLElement[] = [], until = new AbortController(), { signal } = until;
  let click: HTMLElement | null = null, wait: HTMLElement | null = null, begun = false;

  function row(cls: string, text: string): HTMLElement {
    const el = document.createElement("div");
    el.className = cls;
    el.textContent = text;
    rows.push(el);
    return el;
  }
  function remember(...shown: HTMLElement[]): void {
    wait ??= row("note", "The simulator is still loading. This runs as soon as it is here.");
    log.append(...shown, wait);
  }
  root.addEventListener("click", (e) => {
    const el = (e.target as Element).closest<HTMLElement>("button, [role=button]");
    if (!el) return;
    click = el;
    remember();
  }, { signal });
  root.querySelector(".line")!.addEventListener("submit", (e) => {
    e.preventDefault();
    const line = input.value.trim();
    input.value = "";
    if (!line) return;
    lines.push(line);
    remember(row("cmdline", `${root.querySelector(".line label")!.textContent} ${line}`));
  }, { signal });

  // Ends the early time: from now on the app hears everything itself.
  function early(): Early {
    until.abort();
    for (const el of rows) el.remove();
    const nameOf = (el: Element) => el.getAttribute("aria-label") ?? el.textContent!.trim(), name = click?.closest(".board") ? nameOf(click) : ""; // the board is drawn new, so its buttons are found by name
    return { lines, pressed: (same) => (same && name ? [...root.querySelectorAll<HTMLElement>(".board :is(button, [role=button])")].find((el) => nameOf(el) === name) : click?.isConnected ? click : null) };
  }

  function sorry(text: string, forget?: () => void): void {
    early();
    const box = root.querySelector(".cbody")!, again = () => location.reload();
    box.innerHTML = `<div class="off" role="alert"><p>${text}</p><button type="button">Reload the page</button>${forget ? '<button type="button">Start over</button>' : ""}</div>`;
    const [reload, over] = box.querySelectorAll("button");
    reload.onclick = again;
    if (over) over.onclick = () => { forget!(); again(); };
  }
  async function begin(): Promise<void> {
    if (begun) return;
    begun = true;
    let forget: (() => void) | undefined;
    try {
      const [app, course] = await Promise.all([import("./app.ts"), load()]);
      forget = () => app.forget(course.lesson);
      await app.start(root, course, early);
    } catch (e) {
      console.error(e);
      sorry(forget ? "The lesson could not start. Reload the page. If that does not help, start over." : "The lesson did not load. Check your internet connection, and reload the page. Your progress is saved.", forget);
    }
  }
  for (const type of ["pointerdown", "keydown", "focusin"]) addEventListener(type, begin, { signal });
  if ("requestIdleCallback" in window) requestIdleCallback(begin, { timeout: 1500 });
  else setTimeout(begin, 200);
}
