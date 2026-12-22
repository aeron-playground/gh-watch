// The lesson page at work: one store, and three parts that draw themselves from it.
import { createBoard } from "./board.ts";
import { createCoach } from "./coach.ts";
import type { Arrow } from "./arrow.ts";
import { createDrag, spotOf } from "./drag.ts";
import type { Effects } from "./effects.ts";
import { createFiles } from "./files.ts";
import type { Lesson } from "./lesson.ts";
import { createMenu, createSteps } from "./menu.ts";
import { calm, endEffects } from "./motion.ts";
import { dropCommand, menuFor } from "./moves.ts";
import { named, now, ownInputs, stepOf } from "./runner.ts";
import { createStore, type Change, type Disk } from "./store.ts";
import { createTerminal } from "./terminal.ts";
import { createTips } from "./tips.ts";

const more = () => import("./more.ts");
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const NUDGE = "Stuck? That is fine. Press Show me, and watch how it is done.";
const NOT_HERE = "That did not work from here. Press Restart this step, and then Show me again.";

// The browser can refuse storage, for example in some private windows.
function disk(): Disk | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export interface Early { click?: string; line?: string } // what the visitor did before the app was here

export async function start(root: HTMLElement, lesson: Lesson, _early: Early = {}): Promise<void> {
  const store = await createStore(lesson, disk(), more), { play } = store;
  let turn = 0; // goes up when the learner does something else, so a running Show me stops
  let wonAt = 0, nudged = -1;

  const last = () => play.step === play.lesson.steps.length - 1;
  const terminal = createTerminal(root, store, {
    command: () => (play.won === null ? stepOf(play).command && named(stepOf(play).command!, now(play).branch) : undefined),
    goOn() {
      if (play.won === null || last()) return false;
      if (performance.now() - wonAt > 400) next(); // a double Enter must not skip what just happened
      return true;
    },
    calm,
  });
  const coach = createCoach(root, store), board = createBoard(root, store), files = createFiles(root, store);
  let effects: Effects | null = null, arrow: Arrow | null = null; // both come with the second download
  const asked = () => (play.won === null ? stepOf(play) : null); // the step, while it still wants something
  const run = (line: string) => { turn++; void terminal.perform(line); };
  const tips = createTips(root), steps = createSteps(root);
  const menu = createMenu(root, {
    choices: (what) => menuFor(now(play), what, asked()),
    pick(c) {
      terminal.focus();
      if (c.fill) terminal.fill(c.command);
      else run(c.command);
    },
  });
  // What the step wants dragged, and where to.
  function wanted(): { what: string; onto: string } | null {
    const d = asked()?.drag, { branch } = now(play);
    return d ? { what: named(d.what, branch), onto: named(d.onto, branch) } : null;
  }
  const drag = createDrag(root, {
    command: (what, onto) => dropCommand(now(play), asked(), what, onto),
    best(what) {
      const want = wanted();
      return want?.what === what ? want.onto : null;
    },
    begin() { tips.hide(); arrow?.hide(); },
    drop(line) { terminal.focus(); run(line); },
    missed: () => arrow?.soon(),
  });
  const undo = root.querySelector<HTMLButtonElement>('[data-a="undo"]')!;

  function draw(c: Change | null): void {
    const n = now(play);
    board.draw(n, c);
    const lost = files.draw(n);
    terminal.draw(n);
    if (coach.draw() || lost) terminal.focus();
    steps.refresh();
    undo.disabled = !store.canUndo();
  }

  let was = play.won !== null;
  store.on((c) => {
    drag.cancel();
    menu.close();
    tips.hide();
    arrow?.hide();
    if (c.how !== "note") { board.finish(); endEffects(); } // a new change never waits for the last one's motion
    const show = effects?.before(c), won = play.won !== null && !was;
    if (won) wonAt = performance.now();
    was = play.won !== null;
    draw(c);
    show?.();
    if (won && last() && c.how === "run") effects?.finale();
    arrow?.soon();
    if (c.result?.fill) terminal.fill(c.result.fill);
    const failed = play.ran.filter((r) => r.code !== 0).length;
    if (c.result?.code && play.won === null && failed >= 2 && nudged !== play.step) {
      nudged = play.step;
      store.say(NUDGE);
    }
  });

  function next(): void {
    turn++;
    void store.next();
  }

  // Does the step for the learner: fixes the typo first, then types the command.
  async function showMe(): Promise<void> {
    const mine = ++turn, inputs = ownInputs(play);
    for (const [i, input] of inputs.entries()) {
      if (i && !calm()) await sleep(450);
      if (turn !== mine) return;
      if (typeof input === "string") await terminal.perform(input);
      else store.act(input);
    }
    if (turn === mine && play.won === null) store.say(NOT_HERE);
  }

  async function copy(button: HTMLElement): Promise<void> {
    const text = named(stepOf(play).command ?? "", now(play).branch);
    const done = await navigator.clipboard.writeText(text).then(() => "Copied", () => "Not copied");
    button.textContent = done;
    await sleep(1300);
    if (button.isConnected) button.textContent = "Copy";
  }

  const acts: Record<string, (el: HTMLElement) => void> = {
    show: () => void showMe(),
    next,
    copy: (el) => void copy(el),
    restart() { turn++; store.restart(); },
    undo() { turn++; store.undo(); terminal.focus(); },
    fix() { turn++; const input = ownInputs(play)[0]; if (input && typeof input !== "string") store.act(input); },
  };
  root.addEventListener("click", (e) => {
    const el = (e.target as Element).closest<HTMLElement>("[data-a], [data-ch], [data-cmd], [data-run], [data-file], [data-drag], [data-tip]");
    if (!el) return;
    const { a, ch, cmd, run: way, file, drag: what } = el.dataset;
    if (a) acts[a]?.(el);
    else if (ch) { turn++; void store.goChapter(Number(ch)); }
    else if (file) files.open(file);
    else if (cmd) terminal.fill(cmd);
    else if (way) run(way);
    else if (!what || !menu.open(el)) tips.show(el);
  });
  root.addEventListener("keydown", (e) => { // the blocks of the places are not real buttons
    const el = e.target as HTMLElement;
    if ((e.key !== "Enter" && e.key !== " ") || !el.matches(".who[role=button]")) return;
    e.preventDefault();
    menu.open(el);
  });

  draw(null);
  root.dataset.ready = "";
  terminal.focus();
  store.load().then(more).then((m) => {
    effects = m.createEffects(root, board);
    arrow = m.createArrow(root, () => {
      const want = root.matches(".dragging") ? null : wanted(), from = want && root.querySelector(`.board [data-drag="${want.what}"]`), to = want && spotOf(root, want.onto);
      return from && to ? [from, to] : null;
    });
    arrow.soon();
  }, () => {}); // the store asks again when it needs it
}
