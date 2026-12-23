// Checks the built site in ./dist and fails when something a visitor would notice is wrong.
import { fileURLToPath } from "node:url";
import { externalRequests, lessonWeight, pageWeight } from "./budget.mjs";
import { checkFonts } from "./fonts.mjs";
import { findBrokenLinks } from "./links.mjs";

const BASE = "/gh-watch";
const FONT_CSS = "https://api.fontshare.com/v2/css?f[]=general-sans@400,500,600&display=swap";
// Gzip KB a page may use: 15 percent more than today, and never more than the design allows (60 and 95 for a lesson's scripts).
const LESSON = { html: 5, css: 8.5, start: 60, total: 95 };
const BUDGETS = [
  ["home page", "index.html", pageWeight, { html: 8, css: 7.7, js: 12.8 }], // js includes the demo, which loads later
  ["lesson 1", "learn/first-contribution/index.html", lessonWeight, LESSON],
  ["lesson 2", "learn/conflicts/index.html", lessonWeight, LESSON],
  ["playground", "learn/playground/index.html", lessonWeight, LESSON],
];
const dist = fileURLToPath(new URL("../dist", import.meta.url));

const kb = (bytes) => (bytes / 1024).toFixed(1) + " KB";
const weights = BUDGETS.map(([name, page, weigh, limits]) => ({ name, limits, size: weigh(dist, page) }));

const problems = [
  ...findBrokenLinks(dist, BASE).map((p) => "broken link: " + p),
  ...externalRequests(dist).map((p) => "request to another website: " + p),
  ...weights.flatMap(({ name, limits, size }) => Object.keys(limits).filter((k) => size[k] > limits[k] * 1024)
    .map((k) => `${name}: ${k} is ${kb(size[k])}, over the ${limits[k]} KB budget`)),
  ...(await checkFonts(dist, FONT_CSS)).map((p) => "font: " + p),
];

for (const problem of problems) console.log(problem);
for (const { name, limits, size } of weights) {
  console.log(`${name}, gzip: ${Object.keys(limits).map((k) => `${k} ${kb(size[k])} of ${limits[k]}`).join(", ")}`);
}
console.log(`site checks: ${problems.length} problems`);
process.exitCode = problems.length ? 1 : 0;
