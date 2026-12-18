// Checks the built site in ./dist and fails when something a visitor would notice is wrong.
import { fileURLToPath } from "node:url";
import { findBrokenLinks } from "./links.mjs";

const BASE = "/gh-watch";
const dist = fileURLToPath(new URL("../dist", import.meta.url));

const problems = [
  ...findBrokenLinks(dist, BASE).map((p) => "broken link: " + p),
];

for (const problem of problems) console.log(problem);
console.log(`site checks: ${problems.length} problems`);
process.exitCode = problems.length ? 1 : 0;
