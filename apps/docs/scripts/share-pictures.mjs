// Makes the pictures for shared links from the built site. After a build: node scripts/share-pictures.mjs
import { existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const file = (path) => fileURLToPath(new URL("../" + path, import.meta.url)), SITE = "http://site.test/gh-watch/";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });

// A page of the built site, without a server.
async function open(path, viewport = { width: 1532, height: 748 }, deviceScaleFactor = 2) {
  const page = await browser.newPage({ viewport, deviceScaleFactor, reducedMotion: "reduce", timezoneId: "UTC" });
  await page.clock.setFixedTime("2026-12-18T21:40:00Z"); // so the clock in the bar is the same in every run
  await page.route("**/*", (route) => {
    const name = new URL(route.request().url()).pathname.replace("/gh-watch/", "dist/").replace(/\/$/, "/index.html");
    return existsSync(file(name)) ? route.fulfill({ path: file(name) }) : route.abort();
  });
  await page.addInitScript(() => { localStorage["gh-watch:look"] = "tokyo-night"; });
  await page.goto(SITE + path);
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const photo = async (part, options) => `data:image/png;base64,${(await part.screenshot(options)).toString("base64")}`;

// The playground brings our font and colours. Only its body is replaced.
async function card(name, place, css, html) {
  const page = await open("learn/playground/", { width: 1200, height: 630 }, 1);
  const bar = ["gh-watch", "learn", "git book", "guide"].map((p, i) => `<span${p === place ? ' class="on"' : ""}><i>${i + 1}</i> ${p}</span>`).join("");
  await page.evaluate(([css, html]) => { document.body.innerHTML = `<style>${css}</style>${html}`; }, [`
    body { position: relative; display: block; width: 1200px; height: 630px; min-height: 0; overflow: hidden; background: var(--deep); }
    .top { display: flex; height: 48px; padding: 0 10px; background: var(--bg); font-size: 19px; line-height: 48px; }
    .top span { padding: 0 16px; }
    .top i { color: var(--dim); font-style: normal; }
    .top .on, .top .on i { background: var(--ac); color: var(--bg); font-weight: 700; }
    h1, p, img { position: absolute; left: 48px; margin: 0; }
    h1 { top: 88px; font-size: 76px; line-height: 1; letter-spacing: -0.04em; }
    p { top: 188px; color: var(--fg); font-size: 27px; }
    img { border: 2px solid var(--line); }
    ${css}`, `<div class="top">${bar}</div>${html}`]);
  await page.waitForTimeout(200);
  await page.screenshot({ path: file(`public/share/${name}.png`) });
  await page.close();
}

mkdirSync(file("public/share"), { recursive: true });

// The real home page, with only its headline and the panel, and larger letters.
const home = await open("", { width: 1200, height: 630 }, 1);
await home.addStyleTag({ content: `
  .git, .shell, .more, footer, .hello p, .cmd, .tray .look, .refresh, .made { display: none !important; }
  .bar { height: 48px !important; }
  .bar :is(a, .clock) { font-size: 19px !important; }
  .screen { grid-template: minmax(0, 1fr) / 440px minmax(0, 1fr) !important; height: 582px !important; min-height: 0 !important; }
  .hello .in { padding-inline: 30px !important; }
  h1 { font-size: 43px !important; }
  .panel { zoom: 1.32; }` });
await home.locator("#panel[data-ready]").waitFor();
await home.waitForTimeout(300);
await home.screenshot({ path: file("public/share/home.png") });

const play = await open("learn/playground/?scene=behind");
await play.locator('[data-scene="behind"][aria-pressed="true"]').waitFor();
await play.fill("#in", "git fetch upstream");
await play.press("#in", "Enter");
await play.waitForTimeout(1500);
const board = await photo(play.locator("#laptop"));
await card("lessons", "learn", "img { top: 258px; width: 1310px; border: 0; }",
  `<h1>Learn git by doing it</h1><p>Type a command or drag a commit, and see what it does.</p><img src="${board}">`);

const merge = await open("learn/git/merge/", { width: 900, height: 900 });
const answer = await photo(merge.locator("main .expressive-code").first()), graph = await photo(merge.locator("main figure.commits svg").nth(1));
await card("book", "git book", `
  .answer { top: 258px; width: 700px; border: 0; }
  .graph { top: auto; right: 48px; bottom: 32px; left: auto; width: 620px; }`,
`<h1>The git book</h1><p>Short pages in simple words. Every example was run in real git.</p><img class="answer" src="${answer}"><img class="graph" src="${graph}">`);

const road = await open("learn/contribute/git/#road-release", { width: 1390, height: 760 });
await card("contribute", "learn", "img { top: 244px; width: 1104px; border: 0; }",
  `<h1>Contribute to Git or Linux</h1><p>The way of a real change, from your laptop to the release.</p><img src="${await photo(road.locator(".stairs"))}">`);

await browser.close();
