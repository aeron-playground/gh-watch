import { createWorld } from "./sim.mjs";
import { YOU, MIRA } from "./seed.mjs";

// 200 commits, each changing one line of one of three files.
export function bigWorld() {
  const names = ["a.txt", "b.txt", "c.txt"];
  const files = names.map(() => Array.from({ length: 20 }, (_, i) => `line ${i}`));
  const seed = [];
  for (let n = 0; n < 200; n++) {
    const f = n % 3;
    files[f][n % 20] = `line ${n % 20}, changed by commit ${n}`;
    const changed = n < 3 ? Object.fromEntries(names.map((p, i) => [p, files[i].join("\n") + "\n"])) : { [names[f]]: files[f].join("\n") + "\n" };
    seed.push({ by: MIRA, message: `Commit ${n}`, files: changed });
  }
  return createWorld({ user: YOU, seed });
}
