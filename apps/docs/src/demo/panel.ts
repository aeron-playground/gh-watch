// Everything a visitor or the background timer can do with the panel.
import { POOL, HANDLES } from "./data.ts";
import { UNDO_MS } from "./rules.ts";
import * as S from "./state.ts";
import type { Arrival, DemoState, Win } from "./state.ts";
import { reducedMotion } from "./view.ts";
import type { View } from "./view.ts";

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export function createPanel(view: View) {
  let s: DemoState = S.initialState(Date.now());
  let open = true;
  let arrivals = 0;
  let undoTimer = 0;

  const draw = (o?: Parameters<View["draw"]>[2]) => view.draw(s, Date.now(), o);

  function nextArrival(key?: string): Arrival | null {
    const checked = s.targets.filter((t) => t.checked).slice(0, 3);
    const target = key ?? checked[Math.floor(Math.random() * checked.length)]?.key;
    if (!target) return null;
    const i = arrivals++;
    const [kind, title] = POOL[i % POOL.length];
    return { key: target, kind, title, who: HANDLES[(i * 3 + 1) % HANDLES.length] };
  }

  function drawArrival(a: Arrival | null, o: Parameters<View["draw"]>[2] = {}) {
    const t = a && s.targets.find((x) => x.key === a.key);
    if (!t) return draw(o);
    draw({ ...o, freshItem: t.open ? `${t.key}#${t.items[0].n}` : undefined, freshRow: t.open ? undefined : t.key,
      pop: t.key, popBadge: true });
  }

  return {
    get state() { return s; },
    get open() { return open; },
    draw,

    tick() { view.tick(s, Date.now()); },

    setOpen(next: boolean) {
      if (open === next) return;
      open = next;
      if (open) draw();
      else view.showError("");
      view.setOpen(open);
    },

    toggle(key: string) {
      s = S.toggleOpen(s, key);
      if (s.targets.find((t) => t.key === key)?.open) draw({ opening: key });
      else view.shutRow(key);
    },

    setWindow(win: Win) {
      if (s.win === win) return;
      s = S.setWindow(s, win);
      draw({ roll: true });
    },

    async markSeen() {
      s = S.markSeen(s);
      view.fadePlus();
      if (!reducedMotion()) await sleep(400);
      draw();
    },

    async refresh(): Promise<void> {
      const { state, started } = S.startRefresh(s, Date.now());
      if (!started) {
        if (!s.refreshing) view.toast("Skipped: gh-watch checks GitHub at most once a minute, to go easy on your account.");
        return;
      }
      s = state;
      view.tick(s, Date.now());
      await sleep(1200);
      const waiting = s.targets.some((t) => !t.checked);
      const arrival = Math.random() < 0.6 ? nextArrival() : null;
      s = S.finishRefresh(s, arrival, Date.now());
      drawArrival(arrival, { roll: true });
      if (!arrival && !waiting) view.toast("Nothing new. GitHub answered “not modified”, which uses none of your hourly budget.");
    },

    backgroundCheck(key?: string) {
      if (s.refreshing) return;
      const arrival = key || Math.random() < 0.75 ? nextArrival(key) : null;
      s = S.backgroundCheck(s, arrival, Date.now());
      drawArrival(arrival, { roll: true });
    },

    add(text: string): boolean {
      const { state, error } = S.addTarget(s, text, Date.now());
      view.showError(error ?? "");
      if (error) return false;
      s = state;
      view.input.value = "";
      const { key } = s.targets[s.targets.length - 1];
      draw({ freshRow: key });
      view.showRow(key);
      return true;
    },

    async remove(key: string) {
      const row = view.row(key);
      if (!row || row.classList.contains("leaving")) return;
      const hadFocus = row.contains(document.activeElement);
      row.classList.add("leaving");
      if (!reducedMotion()) await sleep(250);
      s = S.removeTarget(s, key, Date.now());
      draw();
      if (hadFocus) view.undo.querySelector("button")?.focus({ preventScroll: true });
      clearTimeout(undoTimer);
      undoTimer = window.setTimeout(() => {
        s = { ...s, removed: null };
        draw();
      }, UNDO_MS);
    },

    undo() {
      const key = s.removed?.target.key;
      clearTimeout(undoTimer);
      s = S.undoRemove(s, Date.now());
      draw({ freshRow: key });
      if (!key) return;
      view.showRow(key);
      view.row(key)?.querySelector<HTMLElement>(".tri")?.focus({ preventScroll: true });
    },
  };
}

export type Panel = ReturnType<typeof createPanel>;
