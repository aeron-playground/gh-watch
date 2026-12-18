import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { findBrokenLinks } from "../scripts/links.mjs";

const fixture = (name) => fileURLToPath(new URL("./fixtures/" + name, import.meta.url));

test("a site whose links all resolve has no broken links", () => {
  assert.deepEqual(findBrokenLinks(fixture("links-ok"), "/gh-watch"), []);
});

test("a missing page, a link without the base and a missing image are reported", () => {
  assert.deepEqual(findBrokenLinks(fixture("links-broken"), "/gh-watch").sort(), [
    "index.html -> /gh-watch/img/missing.png",
    "index.html -> /gh-watch/nope/",
    "index.html -> /guide/ (missing /gh-watch)",
  ]);
});
