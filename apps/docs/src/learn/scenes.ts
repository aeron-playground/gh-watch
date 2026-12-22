// The starting points of the playground. Each one is a lesson with one step that never ends.
import { ENGINE_VERSION, restore, snapshot, view, type Action, type Scenario, type World } from "@gh-watch/git-sim/start";
import type { Input, Lesson } from "./lesson.ts";
import { FIXED, LUMEN, LUMEN_CLONED } from "./lessons/lumen.ts";
import { needsMore, play } from "./runner.ts";
import { createStore, readAll, type Disk, type More, type Saved, type Store } from "./store.ts";

const BRANCH = "better-readme", FAST = "It starts in one second.", SETUP = "It needs no setup.";
const FASTER = FIXED.replace(FAST, "It starts in half a second."), EASIER = FASTER.replace(SETUP, "It needs no setup and no account.");
const readme = (text: string): Action => ({ type: "edit", path: "README.md", text });
const others = (by: string, message: string, path: string, text: string): Action => ({ type: "push", by, repo: "lumen-dev/lumen", branch: "main", message, files: { [path]: text } });

const WORK: Input[] = [`git switch -c ${BRANCH}`, readme(FASTER), 'git commit -am "Say how fast it starts"', readme(EASIER), 'git commit -am "Say that you need no account"'];
const SENT: Input[] = [...WORK, `git push -u origin ${BRANCH}`];

const scene = (id: string, title: string, setup?: Input[], scenario: Scenario = LUMEN_CLONED): Lesson => ({
  id: "playground", version: 1, title, chapters: ["Playground"], scene: id, scenario, setup,
  steps: [{ id: "play", chapter: 0, title: "Try anything", text: "", needs: [], goal: () => false, after: "" }],
});

export const CLONED = scene("cloned", "Just cloned", []);
export const SCENES = [
  scene("empty", "Nothing yet", [], LUMEN),
  CLONED,
  scene("branch", "A branch with work", WORK),
  scene("behind", "Behind the original", [...SENT, others("jonas", "Add a tip about ports", "docs/ports.md", "Use port 3000 when 8080 is taken.\n"), others("mira", "Thank our helpers", "THANKS.md", "Thank you for every fix.\n")]),
  scene("pr", "An open pull request", [...SENT, "gh pr create --fill"]),
  scene("conflict", "In a conflict", [...WORK, others("jonas", "Say it starts at once", "README.md", FIXED.replace(FAST, "It starts at once.")), "git fetch upstream", "git merge upstream/main"]),
];
export const YOURS = scene("yours", "Your lesson"); // a copy of a lesson's world, so no setup can make it again

export interface SavedWorld { world: string; objects: World["objects"] }
const saved = (id: string, disk: Disk | null): Partial<Saved> | null => {
  const all = readAll(disk);
  return Object.hasOwn(all, id) ? all[id] as Partial<Saved> | null : null;
};

// The world of a saved lesson, to make a copy of. Null when it cannot be used here.
export function savedWorld(id: string, disk: Disk | null): SavedWorld | null {
  try {
    const s = saved(id, disk)!, w: World = { ...JSON.parse(s.world!), objects: s.objects };
    if (s.engine !== ENGINE_VERSION) return null;
    view(w); // it must be a world the board can draw
    return { world: snapshot(w), objects: w.objects };
  } catch {
    return null;
  }
}

// Goes to another start. from: a world to begin with, in place of the scene's own.
export async function enter(store: Store, to: Lesson, from?: SavedWorld | null, text = `A new start: ${to.title}.`): Promise<void> {
  if (!from && needsMore(to, 0)) {
    const { start } = store.play;
    try {
      await store.load();
    } catch {
      return store.say("This start did not load. Check your internet connection. Then try again.");
    }
    if (store.play.start !== start) return; // the visitor chose something else meanwhile
  }
  const p = play({ ...to, setup: from ? [] : to.setup });
  p.lesson = to;
  if (from) {
    p.world.objects = from.objects;
    restore(p.world, from.world);
    p.start = snapshot(p.world);
  }
  store.enter(p, text);
}

export const copied = (store: Store, from: SavedWorld): Promise<void> => enter(store, YOURS, from, "This is a copy of your lesson. Nothing you do here changes the lesson.");
export const again = (store: Store): Promise<void> => enter(store, store.play.lesson, { world: store.play.start, objects: store.play.world.objects });

// The playground as it was left. from: the lesson that the visitor comes from, copied on the first visit.
export async function openPlayground(disk: Disk | null, more: () => Promise<More>, from?: string | null): Promise<Store> {
  const old = saved("playground", disk), scene = [...SCENES, YOURS].find((s) => s.scene === old?.scene);
  const store = await createStore(CLONED, disk, more), world = from && !old ? savedWorld(from, disk) : null;
  if (store.rows.length) store.play.lesson = scene ?? CLONED;
  else if (world) await copied(store, world);
  else if (old?.engine && old.engine !== ENGINE_VERSION) await enter(store, scene?.setup ? scene : CLONED, null, "The simulator got an update, so the playground starts again here.");
  return store;
}
