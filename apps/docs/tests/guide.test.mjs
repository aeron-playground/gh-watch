import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dist, element, read, visibleText } from "./dist.mjs";
import { filesIn, tags } from "../scripts/html.mjs";

const SLUGS = ["", "install", "first-targets", "reading-the-panel", "what-you-can-watch", "time-windows",
  "new-items", "refresh", "login", "contributing", "gentle", "terminal", "good-to-know"];
const url = (slug) => "/gh-watch/guide/" + (slug ? slug + "/" : "");
const page = (slug) => read(`guide/${slug ? slug + "/" : ""}index.html`);
const main = (slug) => visibleText(element(page(slug), "main"));

test("every guide page is built, with real words on it", () => {
  for (const s of SLUGS) {
    assert.ok(existsSync(dist(`guide/${s ? s + "/" : ""}index.html`)), s);
    assert.ok(main(s).split(" ").length > 80, `${s || "index"} is nearly empty`);
  }
});

test("learn and the not found page are built", () => {
  assert.match(visibleText(read("learn/index.html")), /git/);
  assert.match(visibleText(read("404.html")), /not here/i);
  assert.ok(tags(read("404.html")).some((t) => t.name === "a" && t.attrs.href === "/gh-watch/guide/"));
});

test("the sidebar follows the planned order", () => {
  const sidebar = /<nav class="sidebar[\s\S]*?<\/nav>/.exec(page(""))?.[0] ?? "";
  const hrefs = tags(sidebar).filter((t) => t.name === "a").map((t) => t.attrs.href);
  assert.deepEqual(hrefs.filter((h) => h.startsWith("/gh-watch/guide/")), SLUGS.map(url));
});

test("the facts people look for are stated", () => {
  for (const fact of ["owner/repo", "@user", "@user in owner/repo", "20"]) {
    assert.ok(main("what-you-can-watch").includes(fact), fact);
  }
  assert.match(main("first-targets"), /Undo[\s\S]*8 seconds/);
  assert.match(main("install"), /omarchy plugin add https:\/\/github\.com\/aeron-playground\/omarchy-github-watch --enable/);
  assert.match(main("terminal"), /gh extension install aeron-playground\/gh-watch/);
  assert.match(main("refresh"), /once a minute/);
  assert.match(main("refresh"), /off until you say yes/);
  assert.match(main("login"), /60 requests an hour/);
});

test("no page promises what the code cannot keep", () => {
  const root = fileURLToPath(dist(""));
  for (const f of filesIn(root, ".html")) {
    const text = visibleText(read(f));
    for (const bad of ["won't get your account blocked", "never gets blocked", "Get notified", "Coming up."]) {
      assert.ok(!text.includes(bad), f + ": " + bad);
    }
    assert.doesNotMatch(text, /\bAI\b/, f);
  }
});

test("guide pages use the name with a dot, and load the site font", () => {
  assert.match(page(""), /class="[^"]*nbadge[^"]*\bdot\b/);
  assert.ok(tags(page("")).some((t) => t.name === "link" && t.attrs.rel === "preload" && t.attrs.as === "font"));
});

test("the guide says what is only true with a login, and quotes the panel exactly", () => {
  assert.match(main("gentle"), /With a login, that answer does not count/);
  assert.match(main("login"), /Without a login every check counts/);
  assert.match(main(""), /new since you last pressed Mark seen/);
  assert.match(main("good-to-know"), /error \(\S+\) · will retry on next refresh/);
});
