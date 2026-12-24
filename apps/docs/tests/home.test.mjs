import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dist, element, read, visibleText } from "./dist.mjs";
import { scriptsOf } from "../scripts/budget.mjs";

const html = read("index.html");
const REPO = "https://github.com/aeron-playground/gh-watch";

test("the hero says the headline and the real install command", () => {
  assert.equal(visibleText(element(html, "h1")), "Every repo you care about, one click away");
  assert.ok(html.includes("omarchy plugin add https://github.com/aeron-playground/omarchy-github-watch --enable"));
});

test("the bar leads to each part of the site, and marks where you are", () => {
  const nav = element(html, "nav");
  assert.deepEqual([...nav.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ["/gh-watch/", "/gh-watch/learn/", "/gh-watch/learn/git/", "/gh-watch/guide/"]);
  assert.match(nav, /href="\/gh-watch\/" aria-current="page"/);
  assert.equal(nav.match(/aria-current/g).length, 1);
  assert.match(element(read("learn/index.html"), "nav"), /href="\/gh-watch\/learn\/" aria-current="page"/);
});

test("the pages that are not in the bar can be reached too", () => {
  for (const href of ["/gh-watch/guide/install/", "/gh-watch/guide/terminal/", "/gh-watch/guide/gentle/", "/gh-watch/guide/reading-the-panel/", "/gh-watch/changelog/", REPO]) {
    assert.ok(html.includes(`href="${href}"`), href);
  }
});

test("the icon in the bar says what it opens", () => {
  const icon = /<button class="barIcon"[^>]*>/.exec(html)[0];
  assert.match(icon, /aria-label="GitHub watch, 5 new"/);
  assert.match(icon, /aria-expanded="true"/);
  assert.ok(html.includes(`id="${/aria-controls="([^"]+)"/.exec(icon)[1]}"`));
  assert.match(read("learn/index.html"), /<a class="barIcon" href="\/gh-watch\/#panel"/); // no panel on that page
});

test("the terminal window prints what the real command prints", () => {
  const text = /<pre class="term[^>]*>([\s\S]*?)<\/pre>/.exec(html)[1].replace(/<[^>]+>/g, "");
  assert.equal(text.trimEnd(), `$ gh watch
Last 7 days · updated 2m ago
                        Opened  Merged  Issues
lumen-dev/lumen             38      27       9  3 new
nimbus/cli                  21      16      30  2 new
@ana-k in quill/editor       6       4       3
@you                        12      10       1
$`);
});

test("no mockup leftovers and no promises we cannot keep", () => {
  const text = visibleText(html);
  for (const bad of ["Version 6", "Get notified", "won't get your account blocked", "never gets blocked",
    "requests when nothing changed"]) {
    assert.ok(!text.includes(bad), bad);
  }
  assert.ok(!text.includes("Coming soon"));
});

test("the lesson is one click away, and Learn is not soon any more", () => {
  assert.ok(html.includes('href="/gh-watch/learn/first-contribution/"'));
  assert.ok(html.includes('href="/gh-watch/learn/playground/"'));
  assert.doesNotMatch(visibleText(element(html, "nav")), /soon/);
});

test("the home page loads no code of the lessons", () => {
  const root = fileURLToPath(dist("")), everywhere = scriptsOf(root, "changelog/index.html"); // shared by all pages
  const lesson = ["first-contribution", "conflicts", "playground"].flatMap((id) => scriptsOf(root, `learn/${id}/index.html`));
  assert.ok(lesson.length > 4);
  assert.deepEqual(scriptsOf(root, "index.html").filter((f) => lesson.includes(f) && !everywhere.includes(f)), []);
});

test("the page works before any script runs", () => {
  assert.match(visibleText(html), /4,987/);
  assert.match(visibleText(element(html, "aside")), /docs: add a quick start/);
});

test("the page has a footer with the license", () => {
  assert.match(visibleText(element(html, "footer")), /MIT license/);
});

test("the page has one h1, a description and a language", () => {
  assert.equal(html.match(/<h1\b/g).length, 1);
  assert.match(html, /<html[^>]* lang="en"/);
  assert.match(html, /<meta name="description" content="[^"]{50,160}"/);
});

test("the free check is only promised with a login", () => {
  assert.match(visibleText(read("index.html")), /0 budget used by a repo with nothing new, when logged in/);
});
