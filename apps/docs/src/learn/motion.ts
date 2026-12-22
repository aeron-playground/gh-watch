// Everything that moves. Things in a graph glide with one loop, and small effects use the browser's own animations.
import type { Point } from "./graph.ts";

export interface Clock { now(): number; ask(f: () => void): number; drop(id: number): void } // ask: call me before the next picture
export interface Mover {
  at(key: string): Point | undefined; // where it is now
  to(key: string, goal: Point, animate: boolean): void;
  touch(key: string): void; // draws it again, though it did not move
  forget(key: string): void;
  flush(): void; // draws what was placed since the last picture
  finish(): void; // ends every move now
  awake(): boolean;
}
interface Thing { now: Point; from: Point; goal: Point; since: number }

const GLIDE = 420;
const slowing = (t: number): number => 1 - (1 - t) ** 3;
const FRAMES: Clock = { now: () => performance.now(), ask: (f) => requestAnimationFrame(f), drop: (id) => cancelAnimationFrame(id) };

export function createMover(apply: (moved: Map<string, Point>) => void, clock: Clock = FRAMES): Mover {
  const things = new Map<string, Thing>(), moving = new Set<string>();
  let news = new Set<string>(), asked = 0;

  function flush(): void {
    if (!news.size) return;
    const moved = new Map([...news].map((key) => [key, things.get(key)!.now]));
    news = new Set();
    apply(moved);
  }
  function tick(): void {
    asked = 0;
    const time = clock.now();
    for (const key of moving) {
      const t = things.get(key)!, part = Math.min(1, (time - t.since) / GLIDE), k = slowing(part);
      t.now = part === 1 ? t.goal : { x: t.from.x + (t.goal.x - t.from.x) * k, y: t.from.y + (t.goal.y - t.from.y) * k };
      if (part === 1) moving.delete(key);
      news.add(key);
    }
    flush();
    if (moving.size) asked ||= clock.ask(tick);
  }
  return {
    at: (key) => things.get(key)?.now,
    to(key, goal, animate) {
      const t = things.get(key);
      if (t && t.goal.x === goal.x && t.goal.y === goal.y) return; // it is there, or on its way
      if (t && animate) {
        Object.assign(t, { from: t.now, goal, since: clock.now() });
        moving.add(key);
        asked ||= clock.ask(tick);
        return;
      }
      things.set(key, { now: goal, from: goal, goal, since: 0 });
      moving.delete(key);
      news.add(key);
    },
    touch(key) { news.add(key); },
    forget(key) {
      things.delete(key);
      moving.delete(key);
      news.delete(key);
    },
    flush,
    finish() {
      if (asked) clock.drop(asked);
      asked = 0;
      for (const key of moving) {
        const t = things.get(key)!;
        t.now = t.goal;
        news.add(key);
      }
      moving.clear();
      flush();
    },
    awake: () => moving.size > 0,
  };
}

/* Effects */

const live = new Set<Animation>();
let less: MediaQueryList | undefined;
export const calm = (): boolean => (less ??= matchMedia("(prefers-reduced-motion: reduce)")).matches; // the visitor asked for less motion

// Plays one short animation. `done` runs at its end, also when the end comes early.
export function animate(el: Element, frames: Keyframe[], options: KeyframeAnimationOptions, done?: () => void): void {
  if (calm()) return done?.();
  const a = el.animate(frames, { easing: "cubic-bezier(0.3, 0.8, 0.3, 1)", ...options });
  live.add(a);
  a.onfinish = a.oncancel = () => {
    live.delete(a);
    done?.();
  };
}
// Ends every effect now. New input never waits for motion.
export function endEffects(): void {
  for (const a of live) a.finish();
}
