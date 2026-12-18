// The short tour that plays until a visitor clicks, and the checks that bring news afterwards.
import type { Panel } from "./panel.ts";
import type { View } from "./view.ts";

const STOPPED = Symbol("stopped");
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const CURSOR_MS = 950;

export function createTour(view: View, panel: Panel) {
  const { scene } = view;
  const cursor = scene.querySelector<SVGElement>(".cursor")!;
  const hint = scene.querySelector<HTMLElement>(".hint")!;
  const add = scene.querySelector<HTMLElement>(".add")!;
  let run = 0;
  let playing = false;
  let onScreen = true;
  let resume: (() => void)[] = [];
  let at: [number, number] = [0, 0];

  new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    scene.classList.toggle("paused", !onScreen);
    if (onScreen) resume.splice(0).forEach((go) => go());
  }).observe(scene);

  // Nothing plays while nobody can see it.
  async function visible() {
    while (!onScreen) await new Promise<void>((go) => resume.push(go));
  }

  async function wait(ms: number, mine: number) {
    await sleep(ms);
    await visible();
    if (mine !== run) throw STOPPED;
  }

  function place([x, y]: [number, number]) {
    at = [x, y];
    cursor.style.setProperty("--x", x - 3 + "px");
    cursor.style.setProperty("--y", y - 2 + "px");
  }

  function middle(el: Element): [number, number] {
    const s = scene.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return [r.left - s.left + r.width / 2, r.top - s.top + r.height / 2];
  }

  async function click(el: () => Element | null | undefined, mine: number) {
    const target = el();
    if (!target) return;
    cursor.style.opacity = "1";
    place(middle(target));
    await wait(CURSOR_MS, mine);
    const now = el() ?? target;
    const ripple = document.createElement("span");
    ripple.className = "ripple";
    ripple.style.left = at[0] + "px";
    ripple.style.top = at[1] + "px";
    scene.append(ripple);
    setTimeout(() => ripple.remove(), 600);
    now.classList.add("pressed");
    await sleep(130);
    now.classList.remove("pressed");
    await wait(160, mine);
  }

  const button = (act: string) => () => scene.querySelector(`.panel [data-act="${act}"]`);
  const rowButton = (key: string) => () => {
    view.showRow(key);
    return view.row(key)?.querySelector(".tri");
  };

  async function play(mine: number) {
    panel.setOpen(false);
    panel.reset();
    hint.classList.remove("show");
    place([scene.clientWidth * 0.3, scene.clientHeight * 0.6]);
    await wait(1600, mine);
    panel.backgroundCheck("@you");
    hint.classList.add("show");
    await wait(1300, mine);

    await click(() => view.icon, mine);
    hint.classList.remove("show");
    panel.setOpen(true);
    await wait(1700, mine);

    await click(rowButton("lumen-dev/lumen"), mine);
    panel.toggle("lumen-dev/lumen");
    await wait(500, mine);
    await click(rowButton("nimbus/cli"), mine);
    panel.toggle("nimbus/cli");
    await wait(1800, mine);
    await click(button("w7"), mine);
    panel.setWindow("7d");
    await wait(1800, mine);

    await click(() => add, mine);
    add.classList.add("active");
    const text = "@mira in lumen-dev/lumen";
    for (let i = 1; i <= text.length; i++) {
      view.input.value = text.slice(0, i);
      await wait(55, mine);
    }
    await wait(350, mine);
    add.classList.remove("active");
    panel.add(text);
    await wait(1300, mine);

    await click(button("refresh"), mine);
    void panel.refresh("nimbus/cli");
    await wait(1600, mine);
    view.showRow("nimbus/cli");
    await wait(1900, mine);

    await click(button("seen"), mine);
    void panel.markSeen();
    await wait(1500, mine);
    cursor.style.opacity = "0";
    for (const theme of ["night", "forest", "ember"]) {
      view.setTheme(theme);
      await wait(1300, mine);
    }
    await click(() => view.icon, mine);
    panel.setOpen(false);
    await wait(1600, mine);
  }

  return {
    get playing() { return playing; },

    start() {
      const mine = ++run;
      playing = true;
      (async () => {
        while (true) await play(mine);
      })().catch((e) => { if (e !== STOPPED) throw e; });
    },

    // Returns true when a tour was playing.
    stop(): boolean {
      if (!playing) return false;
      playing = false;
      run++;
      cursor.style.opacity = "0";
      hint.classList.remove("show");
      add.classList.remove("active");
      view.input.value = "";
      return true;
    },

    // After the tour, a background check every 16 to 24 seconds. The real plugin's are 15 to 60 minutes apart.
    async live() {
      const mine = ++run;
      while (true) {
        await sleep(16_000 + Math.random() * 8_000);
        await visible();
        if (mine !== run) return;
        if (!document.hidden) panel.backgroundCheck();
      }
    },

    showHint(show: boolean) { hint.classList.toggle("show", show); },
  };
}
