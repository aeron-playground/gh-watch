import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dist, element, read, visibleText } from "./dist.mjs";
import { scriptsOf } from "../scripts/budget.mjs";
import { filesIn } from "../scripts/html.mjs";

const html = read("index.html");
const REPO = "https://github.com/aeron-playground/gh-watch";

test("the hero says the headline and the real install command", () => {
  assert.equal(visibleText(element(html, "h1")), "Every repo you care about, one click away");
  assert.ok(html.includes("omarchy plugin add https://github.com/aeron-playground/omarchy-github-watch --enable"));
});

test("the navbar links carry the base path", () => {
  const nav = element(html, "nav");
  for (const href of ["/gh-watch/#demo", "/gh-watch/guide/", "/gh-watch/learn/", "/gh-watch/changelog/",
    "/gh-watch/guide/install/", REPO]) {
    assert.ok(nav.includes(`href="${href}"`), href);
  }
});

test("terminal links to its guide page, editor is not a link", () => {
  assert.ok(html.includes('href="/gh-watch/guide/terminal/"'));
  assert.doesNotMatch(html, /<a\b[^>]*>\s*Editor/);
  assert.match(visibleText(html), /Editor · soon/);
});

test("the menu button says what it controls", () => {
  const id = /<button[^>]*aria-controls="([^"]+)"[^>]*aria-expanded="false"|<button[^>]*aria-expanded="false"[^>]*aria-controls="([^"]+)"/.exec(html);
  assert.ok(id);
  assert.ok(html.includes(`id="${id[1] ?? id[2]}"`));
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
  assert.match(visibleText(html), /git fetch upstream/);
});

test("the page has a footer with the license", () => {
  assert.match(visibleText(element(html, "footer")), /MIT license/);
});

test("the page has one h1, a description and a language", () => {
  assert.equal(html.match(/<h1\b/g).length, 1);
  assert.match(html, /<html[^>]* lang="en"/);
  assert.match(html, /<meta name="description" content="[^"]{50,160}"/);
});

// Removes every block that starts with the given media query, with whatever is nested in it.
function withoutMedia(css, query) {
  for (let at = css.indexOf(query); at >= 0; at = css.indexOf(query)) {
    let end = css.indexOf("{", at) + 1;
    for (let open = 1; open > 0; end++) open += css[end] === "{" ? 1 : css[end] === "}" ? -1 : 0;
    css = css.slice(0, at) + css.slice(end);
  }
  return css;
}

test("the menu button does not need a new browser", () => {
  const css = filesIn(fileURLToPath(dist("_astro")), ".css").map((f) => read("_astro/" + f)).join("\n").replace(/\s+/g, "");
  const old = withoutMedia(withoutMedia(css, "@media(scripting:enabled)"), "@media(scripting:none)");
  assert.match(old, /\.menu[^{},]*\{display:inline-block/);
});

test("the free check is only promised with a login", () => {
  assert.match(visibleText(read("index.html")), /0 budget used by a repo with nothing new, when logged in/);
});
