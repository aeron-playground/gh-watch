import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { externalRequests, lessonWeight, pageWeight } from "../scripts/budget.mjs";

const fixture = (name) => fileURLToPath(new URL("./fixtures/" + name, import.meta.url));
const gz = (file, name = "weight") => gzipSync(readFileSync(join(fixture(name), file))).length;

test("page weight counts html, css and every reachable chunk once", () => {
  const w = pageWeight(fixture("weight"), "index.html");
  assert.equal(w.js, gz("_astro/entry.js") + gz("_astro/demo.js") + gz("_astro/shared.js"));
  assert.equal(w.css, gz("_astro/a.css"));
  assert.equal(w.html, gz("index.html"));
});

test("code imported by an inline script counts too", () => {
  const w = pageWeight(fixture("weight"), "inline.html");
  assert.equal(w.js, gz("_astro/entry.js") + gz("_astro/demo.js") + gz("_astro/shared.js"));
  assert.equal(w.css, 0);
});

test("a lesson's start is what the page asks for first, and its total is everything it can reach", () => {
  const w = lessonWeight(fixture("lesson"), "index.html"), sum = (...names) => names.reduce((n, x) => n + gz(`_astro/${x}.js`, "lesson"), 0);
  assert.equal(w.start, sum("boot", "helper", "app", "words", "engine"));
  assert.equal(w.total, w.start + sum("more", "deep"));
  assert.equal(w.css, gz("_astro/a.css", "lesson"));
  assert.equal(w.html, gz("index.html", "lesson"));
});

test("load-time requests to other hosts are found, plain links are not", () => {
  assert.deepEqual(externalRequests(fixture("external")).sort(), [
    "_astro/a.css -> https://cdn.example.com/font.woff2",
    "index.html -> https://cdn.example.com/x.css",
    "index.html -> https://cdn.example.com/x.js",
  ]);
});
