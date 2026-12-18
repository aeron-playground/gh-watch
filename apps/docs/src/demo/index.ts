// Starts the desktop demo and connects the visitor's clicks and keys to it.
import { createPanel } from "./panel.ts";
import { createTour } from "./tour.ts";
import { createView, reducedMotion } from "./view.ts";

export function start(scene: HTMLElement): void {
  const view = createView(scene);
  const panel = createPanel(view);
  const tour = createTour(view, panel);
  const modeText = scene.querySelector<HTMLElement>(".modeText")!;
  const replay = scene.querySelector<HTMLButtonElement>(".replay")!;
  const clock = scene.querySelector<HTMLElement>(".clock")!;
  const touch = window.matchMedia("(hover: none)").matches;

  function playTour() {
    modeText.textContent = `Playing a short tour · ${touch ? "tap" : "click"} anywhere to try it`;
    replay.hidden = true;
    tour.start();
  }

  function yourTurn() {
    tour.stop();
    panel.allowRefresh();
    modeText.textContent = "Your turn · it all works · made-up data";
    replay.hidden = reducedMotion();
    void tour.live();
  }

  function setOpen(open: boolean) {
    panel.setOpen(open);
    tour.showHint(!open);
  }

  function act(el: HTMLElement) {
    const key = el.closest<HTMLElement>(".trow")?.dataset.key ?? "";
    const label = panel.state.targets.find((t) => t.key === key)?.label ?? "it";
    const opens = (what: string) => view.toast(`In the real plugin, this opens ${what} on GitHub ↗`);
    switch (el.dataset.act) {
      case "toggle": return panel.toggle(key);
      case "w24": return panel.setWindow("24h");
      case "w7": return panel.setWindow("7d");
      case "seen": return void panel.markSeen();
      case "refresh": return void panel.refresh();
      case "remove": return void panel.remove(key);
      case "undo": return panel.undo();
      case "link": return opens(label);
      case "more": return opens(`a search for ${label}`);
      case "item": return opens("#" + el.dataset.n);
    }
  }

  // A click, not a press, so scrolling past on a phone never stops the tour.
  scene.addEventListener("click", (e) => {
    const target = e.target as Element;
    view.clearToast();
    if (target.closest(".replay")) return playTour();
    const tookOver = tour.playing;
    if (tookOver) yourTurn();
    const theme = target.closest<HTMLElement>("[data-theme-name]");
    const action = target.closest<HTMLElement>(".panel [data-act]");
    if (target.closest(".barIcon")) setOpen(!panel.open);
    else if (theme) {
      view.setTheme(theme.dataset.themeName!);
      setOpen(true);
    } else if (action) act(action);
    else if (!target.closest(".panel, .controls")) setOpen(tookOver);
    else if (tookOver && !panel.open) setOpen(true);
  });

  // Typing or tabbing into the panel is taking over too.
  view.panel.addEventListener("keydown", () => { if (tour.playing) yourTurn(); });
  view.input.addEventListener("input", () => view.showError(""));
  view.input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    if (panel.add(view.input.value)) view.toast("Added. Its numbers come with the next refresh, like in the plugin.");
  });
  scene.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !panel.open) return;
    if (tour.playing) yourTurn();
    setOpen(false);
    view.icon.focus({ preventScroll: true });
  });

  function drawClock() {
    const d = new Date();
    const two = (n: number) => String(n).padStart(2, "0");
    const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).replace(",", "");
    const colon = document.createElement("i");
    colon.className = "colon";
    colon.textContent = ":";
    clock.replaceChildren(`${day} ${two(d.getHours())}`, colon, two(d.getMinutes()));
  }
  drawClock();
  let minute = new Date().getMinutes();
  setInterval(() => {
    if (document.hidden) return;
    if (panel.open) panel.tick();
    if (new Date().getMinutes() === minute) return;
    minute = new Date().getMinutes();
    drawClock();
  }, 1000);

  panel.draw();
  if (reducedMotion()) {
    panel.setOpen(true);
    scene.classList.add("ready");
    yourTurn();
    return;
  }
  // Start closed without playing the closing motion.
  view.setOpen(false);
  requestAnimationFrame(() => scene.classList.add("ready"));
  playTour();
}
