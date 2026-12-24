import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

test("a link to a place that is not on its page is reported", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "links-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "guide"));
  writeFileSync(join(dir, "index.html"), '<p id="panel"></p><a href="#panel"></a><a href="#gone"></a><a href="#"></a><a href="/site/guide/#caf%C3%A9"></a>');
  writeFileSync(join(dir, "guide/index.html"), '<h2 id="café"></h2><a href="/site/#panel"></a><a href="../#demo"></a>');
  assert.deepEqual(findBrokenLinks(dir, "/site").sort(), ["guide/index.html -> ../#demo", "index.html -> #gone"]);
});
