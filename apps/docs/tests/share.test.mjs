// The picture that a chat app shows when somebody shares a link to the site.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { filesIn, tags } from "../scripts/html.mjs";
import { dist, read } from "./dist.mjs";

const SITE = "https://aeron-playground.github.io/gh-watch/";
const pages = filesIn(fileURLToPath(dist("")), ".html").filter((p) => p !== "404.html");
const metas = (page) => tags(read(page)).filter((t) => t.name === "meta").map((t) => t.attrs);
const all = (page, key) => metas(page).filter((m) => (m.property ?? m.name) === key).map((m) => m.content);

test("every page names one picture, with its size and with words for it", () => {
  assert.ok(pages.length > 70);
  for (const page of pages) {
    const [image, ...more] = all(page, "og:image");
    assert.ok(image?.startsWith(SITE + "share/"), `${page}: ${image}`);
    assert.deepEqual(more, [], page);
    assert.deepEqual([all(page, "og:image:width"), all(page, "og:image:height"), all(page, "twitter:card")], [["1200"], ["630"], ["summary_large_image"]], page);
    assert.ok(all(page, "og:image:alt")[0]?.length > 20, page);
  }
});

test("each part of the site has its own picture", () => {
  const of = (page) => all(page, "og:image")[0].replace(SITE + "share/", "");
  assert.deepEqual(["index.html", "guide/index.html", "changelog/index.html", "learn/index.html", "learn/conflicts/index.html", "learn/git/index.html", "learn/git/merge/index.html", "learn/contribute/git/index.html"].map(of),
    ["home.png", "home.png", "home.png", "lessons.png", "lessons.png", "book.png", "book.png", "contribute.png"]);
});

test("each picture is a PNG of 1200 by 630, and small enough for chat apps", () => {
  for (const image of new Set(pages.flatMap((p) => all(p, "og:image")))) {
    const file = dist(image.replace(SITE, ""));
    assert.ok(existsSync(file), image);
    const png = readFileSync(file);
    assert.equal(png.toString("latin1", 1, 4), "PNG");
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], image);
    assert.ok(png.length < 300 * 1024, `${image}: ${Math.round(png.length / 1024)} KB`);
  }
});
