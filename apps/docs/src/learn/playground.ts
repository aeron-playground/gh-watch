// The playground page: its card, its scenes, and the buttons of the other people.
import "./app.ts"; // it is on the page anyway, and this keeps it in one file with the store
import type { Course } from "./lesson.ts";
import { deed, ready, type Deed } from "./people.ts";
import { now } from "./runner.ts";
import { CLONED, SCENES, again, ask, copied, enter, openPlayground, savedWorld } from "./scenes.ts";
import type { Disk } from "./store.ts";

export const LESSONS = ["first-contribution", "conflicts"]; // the pages that can lead here

let disk: Disk | null = null;
const from = (): string | null => LESSONS.find((id) => id === new URLSearchParams(location.search).get("from")) ?? null;

export const COURSE: Course = {
  lesson: CLONED,
  async open(d, more) {
    disk = d;
    const store = await openPlayground(d, more, from()), url = new URL(location.href), scene = url.searchParams.get("scene");
    if (scene !== null && await ask(store, scene)) {
      url.searchParams.delete("scene"); // a reload keeps what the visitor does next
      history.replaceState(history.state, "", url);
    }
    return store;
  },
  // The card is drawn once, on the server. Here only its buttons change.
  coach(root, store) {
    const scenes = root.querySelectorAll<HTMLElement>("[data-scene]"), deeds = root.querySelectorAll<HTMLElement>("[data-deed]"), id = from();
    if (id) root.querySelector<HTMLAnchorElement>(".modes a")!.href = `../${id}/`;
    root.querySelector<HTMLElement>('[data-scene="yours"]')!.hidden = !id || !savedWorld(id, disk);
    return {
      draw() {
        const n = now(store.play);
        for (const el of scenes) el.setAttribute("aria-pressed", String(el.dataset.scene === store.play.lesson.scene));
        for (const el of deeds) el.setAttribute("aria-disabled", String(!ready(n, el.dataset.deed as Deed)));
      },
    };
  },
  acts: (store, stop) => ({
    scene(el) {
      stop();
      const to = SCENES.find((s) => s.scene === el.dataset.scene), world = to ? null : savedWorld(from() ?? "", disk);
      if (to) void enter(store, to);
      else if (world) void copied(store, world);
      else store.say("There is nothing saved of that lesson any more.");
    },
    deed(el) {
      stop();
      const d = deed(now(store.play), el.dataset.deed as Deed);
      if (d.action) store.act(d.action, d.name);
      store.say(d.action ? d.say : d.why);
    },
    over() { stop(); void again(store); },
  }),
};
