// Checks the built site in ./dist and fails when something a visitor would notice is wrong.
import { fileURLToPath } from "node:url";
import { externalRequests, pageWeight } from "./budget.mjs";
import { checkFonts } from "./fonts.mjs";
import { findBrokenLinks } from "./links.mjs";

const BASE = "/gh-watch";
const FONT_CSS = "https://api.fontshare.com/v2/css?f[]=general-sans@400,500,600&display=swap";
// Gzip bytes the home page may use. The js part includes the demo, which loads later.
const BUDGET = { html: 40 * 1024, css: 25 * 1024, js: 35 * 1024 };
const dist = fileURLToPath(new URL("../dist", import.meta.url));

const weight = pageWeight(dist, "index.html");
const kb = (bytes) => (bytes / 1024).toFixed(1) + " KB";

const problems = [
  ...findBrokenLinks(dist, BASE).map((p) => "broken link: " + p),
  ...externalRequests(dist).map((p) => "request to another website: " + p),
  ...Object.keys(BUDGET).filter((k) => weight[k] > BUDGET[k])
    .map((k) => `home page ${k} is ${kb(weight[k])}, over the ${kb(BUDGET[k])} budget`),
  ...(await checkFonts(dist, FONT_CSS)).map((p) => "font: " + p),
];

for (const problem of problems) console.log(problem);
console.log(`home page, gzip: html ${kb(weight.html)}, css ${kb(weight.css)}, js ${kb(weight.js)}`);
console.log(`site checks: ${problems.length} problems`);
process.exitCode = problems.length ? 1 : 0;
