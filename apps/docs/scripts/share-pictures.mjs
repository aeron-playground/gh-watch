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
  await page.goto(SITE + path);
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const photo = async (part, options) => `data:image/png;base64,${(await part.screenshot(options)).toString("base64")}`;

// The home page brings our font and colours. Only its body is replaced.
async function card(name, css, html) {
  const page = await open("", { width: 1200, height: 630 }, 1);
  await page.evaluate(([css, html]) => { document.body.innerHTML = `<style>${css}</style><div class="card">${html}<b class="name">gh-watch<i></i></b></div>`; }, [`
    body { margin: 0; overflow: hidden; }
    .card { position: relative; width: 1200px; height: 630px; overflow: hidden; color: var(--ink); }
    .card * { position: absolute; margin: 0; }
    h1 { font-weight: 500; line-height: 1; letter-spacing: -0.035em; }
    p { font-size: 32px; line-height: 1.3; color: var(--body); }
    .name { right: 56px; top: 58px; font-weight: 600; font-size: 40px; line-height: 1; letter-spacing: -0.05em; }
    .name i { left: calc(100% + 1px); top: -4px; width: 14px; height: 14px; border-radius: 50%; background: var(--red); }
    ${css}`, html]);
  await page.waitForTimeout(200);
  await page.screenshot({ path: file(`public/share/${name}.png`) });
  await page.close();
}

mkdirSync(file("public/share"), { recursive: true });

const home = await open("", { width: 940, height: 748 });
await home.addStyleTag({ content: ".scene .editor, .scene .sky { visibility: hidden; }" }); // else they show at the round corners
await home.locator(".scene").scrollIntoViewIfNeeded();
await home.locator(".panel .trow").first().waitFor();
await home.waitForTimeout(500);
const panel = await photo(home.locator(".panel")), bar = await photo(home.locator(".scene .bar"));
await card("home", `
  .card { background: linear-gradient(#4c82ec, #22409a); }
  .bar { left: 20px; top: 20px; width: 1160px; border-radius: 16px; }
  h1 { left: 48px; top: 178px; color: #fff; font-size: 58px; line-height: 1.06; }
  .name { left: 48px; right: auto; top: 536px; color: #fff; }
  .panel { left: 476px; top: 92px; width: 676px; border-radius: 17px; box-shadow: 0 30px 60px -20px rgb(0 0 0 / 0.55); }`,
`<img class="bar" src="${bar}"><h1>Every repo<br>you care about,<br>one click away</h1><img class="panel" src="${panel}">`);

const play = await open("learn/playground/?scene=behind");
await play.locator('[data-scene="behind"][aria-pressed="true"]').waitFor();
await play.fill("#in", "git fetch upstream");
await play.press("#in", "Enter");
await play.waitForTimeout(1500);
const board = await photo(play.locator("#laptop"));
await card("lessons", `
  .card { background: var(--sky); }
  h1 { left: 56px; top: 52px; font-size: 92px; }
  p { left: 60px; top: 158px; }
  img { left: 56px; top: 236px; width: 1310px; border-radius: 40px; }`,
`<h1>Learn git by doing it</h1><p>Type a command or drag a commit, and see what it does.</p><img src="${board}">`);

const merge = await open("learn/git/merge/", { width: 900, height: 900 });
const answer = await photo(merge.locator("main .expressive-code").first()), graph = await photo(merge.locator("main figure.commits svg").nth(1));
await card("book", `
  .card { background: var(--rose); }
  h1 { left: 56px; top: 52px; font-size: 92px; }
  p { left: 60px; top: 158px; }
  .answer { left: 56px; top: 226px; width: 700px; }
  .graph { right: 56px; bottom: 32px; width: 620px; border-radius: 22px; }`,
`<h1>The git book</h1><p>Short pages in simple words. Every example was run in real git.</p><img class="answer" src="${answer}"><img class="graph" src="${graph}">`);

await browser.close();
