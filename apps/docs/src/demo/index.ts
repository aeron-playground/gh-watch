// Connects the visitor's clicks and keys to the panel, and brings news while it can be seen.
import { createPanel } from "./panel.ts";
import { createView, reducedMotion } from "./view.ts";

export function start(): void {
  const view = createView(), panel = createPanel(view);
  const stacked = matchMedia("(max-width: 1000px)"); // the windows stand under each other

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

  view.panel.addEventListener("click", (e) => {
    view.clearToast();
    const el = (e.target as Element).closest<HTMLElement>("[data-act]");
    if (el) act(el);
  });

  view.icon.addEventListener("click", () => {
    if (!stacked.matches && scrollY < 40) return panel.setOpen(!panel.open);
    panel.setOpen(true);
    view.panel.scrollIntoView({ behavior: reducedMotion() ? "instant" : "smooth" });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !panel.open || stacked.matches) return;
    const inside = view.panel.contains(document.activeElement);
    panel.setOpen(false);
    if (inside) view.icon.focus({ preventScroll: true });
  });

  view.input.addEventListener("input", () => view.showError(""));
  view.input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    if (panel.add(view.input.value)) view.toast("Added. Its numbers come with the next refresh, like in the plugin.");
  });

  let onScreen = true;
  new IntersectionObserver((all) => { onScreen = all[all.length - 1].isIntersecting; }).observe(view.panel);
  // The real plugin checks every 15 to 60 minutes.
  function news(key?: string) {
    if (!document.hidden && (onScreen || !panel.open)) panel.backgroundCheck(key);
    setTimeout(news, 16_000 + Math.random() * 8_000);
  }
  setTimeout(news, 5_000, "lumen-dev/lumen");
  setInterval(() => { if (panel.open && !document.hidden) panel.tick(); }, 1000);

  panel.draw();
  view.panel.dataset.ready = "";
}
