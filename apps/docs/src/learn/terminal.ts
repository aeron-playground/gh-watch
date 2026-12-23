// The terminal: its lines, the input with history, Tab and grey text, and typing for the learner.
import type { Result } from "@gh-watch/git-sim/start";
import { banner, esc, statusLine } from "./html.ts";
import type { Now } from "./lesson.ts";
import { animate } from "./motion.ts";
import { promptOf, type Row, type Store } from "./store.ts";
import { suggest, tab } from "./suggest.ts";

export interface Terminal {
  draw(n: Now): void;
  fill(text: string): void; // puts a line in the input for the learner to finish
  perform(line: string, fast?: boolean): Promise<Result>; // types the line in front of the learner, then runs it. fast: only runs it
  hurry(drop?: boolean): void; // ends a line that is being typed: runs it now, or drops it
  focus(): void;
  hint(): void; // says again what fits the typed line
}
export interface TerminalOptions {
  command(): string | undefined; // what the step asks for, while it is not done
  goOn(): boolean; // an empty Enter. False when there is nothing to go on to
  calm(): boolean; // the visitor asked for less motion
  typed(line: string): void; // the learner's line is another one now
}

const PASTE_LINES = 50;

function rowHTML(r: Row): string {
  const words = r.spans.map((s) => (!("tone" in s) || !s.tone ? esc(s.text) : s.tone === "cmd" ? `<button type="button" data-cmd="${esc(s.text)}">${esc(s.text)}</button>` : `<span class="${esc(s.tone)}">${esc(s.text)}</span>`)).join("");
  return r.kind === "cmd" ? `<div class="cmdline"><i>${esc(r.prompt)} $</i> ${words}</div>` : `<div class="${esc(r.kind)}">${words || "&nbsp;"}</div>`;
}

export function createTerminal(root: HTMLElement, store: Store, o: TerminalOptions): Terminal {
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const box = $(".term"), out = $(".log"), input = $<HTMLInputElement>("#in"), label = $(".line label"), grey = $(".sug"), bar = $(".banner"), status = $(".status");
  const lines = new Map<Row, Element>();
  const fine = matchMedia("(pointer: fine)");
  let at = store.history.length, draft = ""; // where the arrows are in the history, and what was typed before
  let hurry: ((drop?: boolean) => void) | null = null; // while a line is being typed

  const suggestion = (): string => suggest(input.value, o.command(), store.history);
  function hint(): void {
    const s = hurry ? "" : suggestion();
    grey.innerHTML = s ? `<b>${esc(input.value)}</b>${esc(s.slice(input.value.length))}<kbd>Tab</kbd>` : "";
    o.typed(hurry ? "" : input.value);
  }
  function set(text: string): void {
    input.value = text;
    hint();
  }
  // Finishes the last word, or lists the words that fit.
  function finish(value: string): void {
    const found = tab(value, store.help()!.complete(store.play.world, value));
    set(found.text);
    if (found.list.length) store.say(found.list.join("   "));
  }
  function run(line: string): Promise<Result> {
    set("");
    const job = store.run(line);
    at = store.history.length;
    draft = "";
    return job;
  }
  function perform(line: string, fast = false): Promise<Result> {
    hurry?.();
    if (fast || o.calm() || input.value) { // never type over the learner's own words
      const job = store.run(line);
      at = store.history.length;
      return job;
    }
    return new Promise((done) => {
      let n = 0, timer = 0;
      const pace = line.length > 40 ? 8 : 18;
      hurry = (drop) => {
        clearTimeout(timer);
        hurry = null;
        if (!drop) return done(run(line));
        set("");
        done({ lines: [], events: [], code: 1 });
      };
      const type = () => {
        input.value = line.slice(0, ++n);
        timer = window.setTimeout(() => (n < line.length ? type() : hurry?.()), n < line.length ? pace : 140);
      };
      grey.innerHTML = "";
      type();
    });
  }

  $(".line").addEventListener("submit", (e) => {
    e.preventDefault();
    if (hurry) return hurry();
    const line = input.value.trim();
    if (line) void run(line);
    else if (!o.goOn()) set("");
  });
  input.addEventListener("beforeinput", (e) => { // the learner types: finish our line first
    if (!hurry) return;
    hurry();
    if (!e.data || !e.cancelable) return;
    e.preventDefault(); // Safari loses the letter when the input changes under it
    set(e.data);
  });
  input.addEventListener("input", hint);
  input.addEventListener("paste", (e) => {
    const typed = (e.clipboardData?.getData("text") ?? "").split(/\r?\n/).map((l) => l.replace(/^\s*\$ /, "").trim()).filter(Boolean);
    if (typed.length < 2) return;
    e.preventDefault();
    for (const line of typed.slice(0, PASTE_LINES)) void run(line);
  });
  input.addEventListener("keydown", (e) => {
    const { value } = input, end = input.selectionStart === value.length && input.selectionEnd === value.length;
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      if (at === store.history.length) draft = value;
      at = Math.min(store.history.length, Math.max(0, at + (e.key === "ArrowUp" ? -1 : 1)));
      return set(store.history[at] ?? draft);
    }
    if (e.key === "ArrowRight" && end && suggestion()) {
      e.preventDefault();
      return set(suggestion());
    }
    if (e.key !== "Tab" || e.shiftKey || !value || hurry) return; // on an empty line Tab moves on, as everywhere
    e.preventDefault();
    if (suggestion()) return set(suggestion());
    if (store.help()) finish(value);
    else void store.load().then(() => { if (input.value === value) finish(value); }, () => {});
  });
  box.addEventListener("click", (e) => {
    if (!(e.target as Element).closest("button") && !getSelection()?.toString()) input.focus({ preventScroll: true });
  });
  // A letter typed anywhere goes to the input, and so does an Enter that no button or link gets.
  addEventListener("keydown", (e) => {
    const t = e.target as Element;
    if (e.key === "Enter" && t.matches("body, h1") && !e.repeat && !document.querySelector("dialog[open]")) { // on a phone the title has the focus
      e.preventDefault();
      input.focus({ preventScroll: true });
      return input.form!.requestSubmit();
    }
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey || t.closest("input, textarea, [role=menu], dialog") || (e.key === " " && t.closest("button, a, [tabindex]"))) return;
    input.focus({ preventScroll: true });
  });

  return {
    draw(n) {
      const now = new Set(store.rows);
      for (const [row, el] of lines) if (!now.has(row)) { el.remove(); lines.delete(row); }
      if (!lines.size && store.rows.length) out.textContent = ""; // the first note of the page
      for (const row of store.rows) {
        if (lines.has(row)) continue;
        out.insertAdjacentHTML("beforeend", rowHTML(row));
        lines.set(row, out.lastElementChild!);
        if (root.dataset.ready !== undefined) animate(out.lastElementChild!, [{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
      }
      label.textContent = `${promptOf(n.w, n.v)} $`;
      const { play } = store, last = play.step === play.lesson.steps.length - 1;
      input.placeholder = play.won !== null && !last ? "press Enter to go on" : o.command() ? "type the command here" : "type a command";
      for (const [el, html] of [[bar, banner(n)], [status, statusLine(n.v)]] as const) {
        if (el.innerHTML !== html) el.innerHTML = html;
        el.hidden = !html;
      }
      out.scrollTop = out.scrollHeight; // last, because the lines above change its room
      hint();
    },
    fill(text) {
      hurry?.();
      set(text);
      input.focus();
      const at = /(["'])\1$/.test(text) ? text.length - 1 : text.length;
      input.setSelectionRange(at, at);
    },
    perform,
    hint,
    hurry: (drop) => hurry?.(drop),
    focus() { if (fine.matches) input.focus({ preventScroll: true }); }, // on a phone this would open the keyboard
  };
}
