// The lesson page at work: one store, and three parts that draw themselves from it.
import type { Early } from "./boot.ts";
import { createBoard } from "./board.ts";
import { createCoach } from "./coach.ts";
import type { Extras } from "./extras.ts";
import { createFiles } from "./files.ts";
import type { Course, Lesson } from "./lesson.ts";
import { calm, endEffects } from "./motion.ts";
import { createReveal } from "./reveal.ts";
import { named, now, ownInputs, stepOf } from "./runner.ts";
import { createSheet } from "./sheet.ts";
import { createStore, forget as drop, OFFLINE, type Change, type Disk } from "./store.ts";
import { createTerminal } from "./terminal.ts";

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const NUDGE = "Stuck? That is fine. Press Show me, and watch how it is done.";
const NOT_HERE = "That did not work from here. Press Restart this step, and then Show me again.";

// Some private windows refuse storage. The store then says that it cannot save.
function disk(): Disk {
  try {
    return window.localStorage;
  } catch (e) {
    return { getItem: () => null, setItem() { throw e; } };
  }
}

export const forget = (lesson: Lesson): void => drop(lesson, disk());

export async function start(root: HTMLElement, course: Course, early: () => Early): Promise<void> {
  let extras: Extras | null = null, late: typeof import("./more.ts") | null = null, attach = (): void => {};
  const more = () => import("./more.ts").then((m) => { late = m; attach(); return m; }); // each try, also a later one
  const store = await (course.open ? course.open(disk(), more) : createStore(course.lesson, disk(), more)), { play } = store;
  let turn = 0; // goes up when the learner does something else, so a running Show me stops
  let showing = 0; // the turn of the Show me that runs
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
    typed: (line) => extras?.typed(line),
  });
  const coach = (course.coach ?? createCoach)(root, store), board = createBoard(root, store), files = createFiles(root, store);
  const asked = () => (play.won === null ? stepOf(play) : null); // the step, while it still wants something
  const run = (line: string) => { turn++; void terminal.perform(line); };
  const reveal = createReveal(root, createSheet(root));
  const undo = root.querySelector<HTMLButtonElement>('[data-a="undo"]')!, other = root.querySelector<HTMLAnchorElement>(".modes a")!;
  const ask = root.querySelector<HTMLDialogElement>(".ask");
  ask?.addEventListener("close", () => {
    if (ask.returnValue !== "yes") return;
    stop();
    store.startOver();
    terminal.focus();
  });

  const focused = (): boolean => { const el = document.activeElement; return !!el && el !== document.body && !el.matches(":disabled") && el.getClientRects().length > 0; };
  // Back to the terminal. On a phone to the title, because the terminal would open the keyboard.
  function home(): void {
    terminal.focus();
    if (!focused()) root.querySelector<HTMLElement>("h1")!.focus({ preventScroll: true });
  }
  function draw(c: Change | null): void {
    const n = now(play), had = focused();
    board.draw(n, c);
    files.draw(n);
    coach.draw();
    terminal.draw(n); // after the card, which can take some of its room
    undo.disabled = !store.canUndo();
    if (had && !focused()) home(); // the focused button is gone
    other.target = store.saved() ? "" : "_blank"; // leaving this page would lose the work
  }

  let was = play.won !== null, at = play.step;
  store.on((c) => {
    if (c.how !== "note") { board.finish(); endEffects(); } // a new change never waits for the last one's motion
    const show = extras?.before(c), won = play.won !== null && !was;
    was = play.won !== null;
    draw(c);
    show?.();
    const end = won && last(), jump = c.how === "jump" && !play.lesson.scene;
    reveal.after(c, end || jump || at !== play.step);
    at = play.step;
    if (end && c.how === "run") extras?.finale();
    if (c.result?.fill) terminal.fill(c.result.fill);
    const failed = play.ran.filter((r) => r.code !== 0).length;
    if (c.result?.code && play.won === null && failed >= 2 && nudged !== play.step) {
      nudged = play.step;
      store.say(NUDGE);
    }
    if (won) wonAt = performance.now(); // after the drawing, which can take long
  });

  // The learner goes somewhere else: a line that is still being typed for them must not run there.
  function stop(): void {
    turn++;
    terminal.hurry(true);
  }
  function next(): void {
    stop();
    void store.next();
  }

  // Does the step for the learner: fixes the typo first, then types the command.
  async function showMe(): Promise<void> {
    if (showing && showing === turn) return terminal.hurry(); // pressed again: only type faster
    const mine = showing = ++turn, inputs = ownInputs(play);
    for (const [i, input] of inputs.entries()) {
      if (i && !calm()) await sleep(450);
      if (turn !== mine) return;
      if (typeof input === "string") await terminal.perform(input);
      else store.act(input);
    }
    showing = 0;
    if (turn === mine && play.won === null) store.say(NOT_HERE);
  }

  async function copy(button: HTMLElement): Promise<void> {
    const text = named(stepOf(play).command ?? "", now(play).branch);
    const done = await navigator.clipboard.writeText(text).then(() => "Copied", () => "Not copied");
    button.textContent = done;
    await sleep(1300);
    if (button.isConnected) button.textContent = "Copy";
  }

  // A press on something of the board. Before the extras are here, it waits for them.
  function touch(el: HTMLElement): void {
    if (extras) extras.touch(el);
    else store.load().then(() => { if (el.isConnected) extras?.touch(el); }, () => store.say(OFFLINE));
  }

  const acts: Record<string, (el: HTMLElement) => void> = {
    show: () => void showMe(),
    next,
    copy: (el) => void copy(el),
    restart() { stop(); store.restart(); },
    over() { ask!.returnValue = ""; ask!.showModal(); },
    undo() { stop(); store.undo(); terminal.focus(); },
    fix() { turn++; const input = ownInputs(play)[0]; if (input && typeof input !== "string") store.act(input); },
    ...course.acts?.(store, stop),
  };
  root.addEventListener("click", (e) => {
    const el = (e.target as Element).closest<HTMLElement>("[data-a], [data-ch], [data-cmd], [data-run], [data-file], [data-keep], [data-edit], [data-drag], [data-tip]");
    if (!el) return;
    const { a, ch, cmd, run: way, file } = el.dataset;
    if (a) { acts[a]?.(el); if (course.acts && e.detail) terminal.focus(); } // in the playground, a command can follow a click at once
    else if (ch) { stop(); void store.goChapter(Number(ch)); }
    else if (file) files.open(file);
    else if (cmd) terminal.fill(cmd);
    else if (way) { terminal.focus(); run(way); } // the button goes away with its bar
    else touch(el);
  });
  root.addEventListener("keydown", (e) => { // the blocks of the places are not real buttons
    const el = e.target as HTMLElement;
    if ((e.key !== "Enter" && e.key !== " ") || !el.matches(".who[role=button]")) return;
    e.preventDefault();
    touch(el);
  });

  const { lines, pressed } = early(), same = play.step === 0 && !store.rows.length; // same: the visitor saw this step already
  draw(null);
  root.dataset.ready = "";
  terminal.focus();
  attach = () => {
    extras ??= late && late.createExtras(root, {
      board, asked, now: () => now(play), fill: terminal.fill,
      run(line) { home(); run(line); },
      act(a) { stop(); return store.act(a); },
      stop, focus: home, say: store.say,
      file: files.shown,
    });
    if (late) files.use(late.conflictHTML);
    terminal.hint();
  };
  attach();
  store.load().catch(() => {}); // the store asks again when it needs it

  if (same) for (const line of lines) await terminal.perform(line, true);
  else if (lines.length) terminal.fill(lines.at(-1)!); // it was typed for another step, so the learner decides
  pressed(same)?.click(); // none when the step is another one now, or already done
}
