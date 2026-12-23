// A small screen does not show the whole board. This finds what a command changed, and moves the page there.
import type { Event } from "@gh-watch/git-sim/start";
import type { Place } from "./html.ts";
import { calm } from "./motion.ts";
import { SMALL, type Sheet } from "./sheet.ts";
import type { Change } from "./store.ts";

export interface Spot { place: Place; under: boolean } // under: what changed is under the graph, the files or the pull request
export interface Reveal { after(c: Change, card: boolean): void } // card: the page belongs at the top, where the card is

const FILES = ["files", "staged", "unstaged", "op"], SHOWN = ["conflict", "stash"]; // a stash is made of commits that the board does not draw
type Trip = Extract<Event, { type: "transfer" | "rejected" | "place" }>;

// Null when nothing on the board changed, or when somebody else did it.
export function changedPlace(c: Change): Spot | null {
  const events = c.result?.events ?? [], at = (repo: string) => c.after.repos.find((r) => r.name === repo)?.place;
  const spot = (place?: Place, under = false): Spot | null => (place ? { place, under } : null);
  if (!c.line && !events.every((e) => "repo" in e && at(e.repo) === "laptop")) return null;
  if (events.some((e) => e.type === "pr")) return spot("original", true);
  if (!events.length && !c.result?.code && c.line.startsWith("git remote add ")) return spot(c.after.repos.find((r) => c.line.includes(r.name))?.place); // its name is written there
  const trip = events.findLast((e): e is Trip => ["transfer", "rejected", "place"].includes(e.type));
  if (trip) return spot(at(trip.type === "place" ? trip.repo : trip.to));
  const moved = events.flatMap((e) => ("repo" in e ? at(e.repo) ?? [] : []));
  return spot(moved.find((p) => p !== "laptop") ?? moved[0], events.some((e) => SHOWN.includes(e.type)) || events.every((e) => FILES.includes(e.type)));
}

const GLIDE = 500, SLOW = 50; // ms. SLOW: the most that one frame counts for, so a busy phone skips nothing
const LEAST = 130; // px that the docked words need between the bar and an open terminal
const AIR = 8, TOP = 24, UNDER = 18; // px. Above TOP the card counts as in view. UNDER: how far the docked words go behind the terminal

export function createReveal(root: HTMLElement, sheet: Sheet): Reveal {
  const $ = (sel: string) => root.querySelector<HTMLElement>(sel)!;
  const small = matchMedia(SMALL), fine = matchMedia("(pointer: fine)"), bar = $("header"), term = $(".term"), card = root.querySelector<HTMLElement>(".cbody"), input = $("#in");
  const flat = matchMedia("(max-height: 480px)"); // a phone on its side: the low sheet shows no output. The same height is in phone.css
  const news = () => card?.querySelector<HTMLElement>(".news");
  let moving = 0, fingers = 0; // moving: the next frame of a move that runs. fingers: how many are on the page

  function stop(): void {
    cancelAnimationFrame(moving);
    moving = 0;
  }
  function go(top: number): void {
    if (fingers) return; // the learner holds the page
    cancelAnimationFrame(moving);
    const from = scrollY, end = Math.min(Math.max(top, 0), document.documentElement.scrollHeight - innerHeight);
    let t = 0, last = performance.now();
    const frame = (now: number): void => { // not the browser's own smooth scrolling, because Firefox does not let a page stop it
      t = calm() ? 1 : Math.min(1, t + Math.min(SLOW, Math.max(0, now - last)) / GLIDE);
      last = now;
      moving = t < 1 ? requestAnimationFrame(frame) : 0;
      scrollTo({ top: from + (end - from) * t * t * (3 - 2 * t), behavior: "instant" });
    };
    frame(last);
  }
  // The words about the last command leave the card, and stand above the terminal. The card keeps its height.
  function dock(on: boolean): void {
    const words = on && news();
    if (words && !root.matches(".away")) card!.style.minHeight = `${card!.offsetHeight}px`;
    if (!words && card) card.style.minHeight = "";
    root.classList.toggle("away", !!words);
    document.documentElement.style.setProperty("--news", words ? `${words.offsetHeight}px` : "0px");
  }
  // The docked words stand on an open terminal too. False when it is low, or when there is no room for them.
  function onTop(): boolean {
    const yes = term.matches(".tall") && term.getBoundingClientRect().top - bar.getBoundingClientRect().bottom >= LEAST;
    document.documentElement.style.setProperty("--sheet", yes ? `${term.offsetHeight}px` : "");
    return yes;
  }
  // The free part of the screen.
  function room(): [number, number] {
    const docked = root.matches(".away") ? news()!.offsetHeight - UNDER : 0; // its full height, also while it still comes in
    return [bar.getBoundingClientRect().bottom + AIR, term.getBoundingClientRect().top - docked - AIR];
  }
  function inView(el: Element): boolean {
    const [top, bottom] = room(), r = el.getBoundingClientRect();
    return Math.min(r.bottom, bottom) - Math.max(r.top, top) >= Math.min(r.height, bottom - top) * 0.8;
  }

  const back = (): void => { if (!moving && scrollY < TOP && root.matches(".away") && !onTop()) dock(false); }; // the card is in view again
  for (const type of ["pointerdown", "touchmove", "wheel", "keydown"]) addEventListener(type, stop, { passive: true });
  for (const type of ["touchstart", "touchend", "touchcancel"]) addEventListener(type, (e) => { fingers = (e as TouchEvent).touches.length; }, { passive: true });
  addEventListener("pointerup", () => { fingers = 0; }, true); // it comes before touchend, and before a drop runs its command
  addEventListener("scroll", back, { passive: true });
  small.addEventListener("change", () => { onTop(); dock(false); });
  sheet.moved = () => {
    const words = news();
    if (onTop() && words && !inView(words)) dock(true);
    else back();
  };

  return {
    after(c, top) {
      if (!small.matches || (c.how === "note" && !top)) return;
      const spot = c.how === "run" && !top ? changedPlace(c) : null;
      if (top || spot) sheet.tall(false);
      else if (c.line) sheet.tall(!!c.result && (c.result.lines.length > (flat.matches ? 0 : 1) || c.result.code > 0), true);
      if (c.line && !c.result?.code && !fine.matches) input.blur(); // the phone's keyboard would hide the board or the output. After an error the learner types again
      if (top) {
        dock(false);
        return go(0);
      }
      const lane = spot && $(`#${spot.place}`), part = spot?.under ? lane!.querySelector<HTMLElement>(".side")! : lane, words = news();
      if (words && (root.matches(".away") || (part ? !inView(part) || !inView(words) : scrollY >= TOP))) dock(true);
      else dock(false);
      if (!part || inView(part)) return;
      const [from, to] = room(), all = lane!.offsetHeight <= to - from, r = (all ? lane! : part).getBoundingClientRect();
      go(scrollY + (r.top < from || r.height > to - from ? r.top - from : r.bottom - to));
    },
  };
}
