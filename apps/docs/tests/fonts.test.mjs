import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkFonts } from "../scripts/fonts.mjs";

const OWN = fileURLToPath(new URL("../src/fonts/", import.meta.url)), FILES = ["jetbrains-mono-regular.woff2", "jetbrains-mono-bold.woff2"];

// A built site with some of our own font files.
function distWith(t, files) {
  const dir = mkdtempSync(join(tmpdir(), "fonts-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "_astro/fonts"), { recursive: true });
  for (const file of files) copyFileSync(join(OWN, file), join(dir, "_astro/fonts", file));
  return dir;
}

test("our own font files pass, they are small, and their license is there", (t) => {
  assert.deepEqual(checkFonts(distWith(t, FILES)), []);
  for (const file of FILES) assert.ok(readFileSync(join(OWN, file)).length < 8 * 1024, file);
  assert.match(readFileSync(join(OWN, "OFL.txt"), "utf8"), /SIL Open Font License/i);
});

test("a font from somewhere else is reported", (t) => {
  const dir = distWith(t, FILES);
  writeFileSync(join(dir, "_astro/fonts/other.woff2"), "another font");
  assert.deepEqual(checkFonts(dir), ["_astro/fonts/other.woff2 is not in src/fonts"]);
});

test("a site without its font is reported", (t) => {
  assert.deepEqual(checkFonts(distWith(t, [])), ["no font files in the built site"]);
});
