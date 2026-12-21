// A longer random walk against real git: node tests/tools/long-walk.mjs <seed> <steps>
import { runWalk } from "../helpers/walk.mjs";

const seed = Number(process.argv[2] ?? 1), steps = Number(process.argv[3] ?? 1000);
if (!Number.isInteger(seed) || !Number.isInteger(steps) || steps < 1) {
  console.error("Usage: node tests/tools/long-walk.mjs <seed> <steps>");
  process.exit(2);
}
try {
  const { skipped } = runWalk(seed, steps);
  console.log(`walk ${seed}: ${steps} inputs matched real git, ${skipped} refused by the simulator`);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
