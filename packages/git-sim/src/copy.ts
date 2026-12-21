import { commitAt } from "./objects.ts";
import type { World } from "./world.ts";

// Gives place `to` every commit the tips reach that it lacks, and returns them oldest first.
export function copyCommits(w: World, from: string, to: string, tips: string[]): string[] {
  const have = w.repos[to].commits, source = w.repos[from].commits;
  const added: string[] = [];
  const seen = new Set<string>();
  // Parents before children, so the list reads oldest first.
  const visit = (start: string): void => {
    const stack: [string, boolean][] = [[start, false]];
    while (stack.length) {
      const [id, done] = stack.pop()!;
      if (done) { have[id] = 1; added.push(id); continue; }
      if (seen.has(id) || Object.hasOwn(have, id)) continue;
      if (!Object.hasOwn(source, id)) throw new Error(`${from} does not have commit ${id}`);
      seen.add(id);
      stack.push([id, true]);
      for (const p of [...commitAt(w.objects, id).parents].reverse()) stack.push([p, false]);
    }
  };
  for (const tip of tips) visit(tip);
  return added;
}
