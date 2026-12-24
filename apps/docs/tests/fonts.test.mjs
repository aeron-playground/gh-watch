import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkFonts } from "../scripts/fonts.mjs";

const CSS_URL = "https://api.fontshare.com/v2/css?f[]=general-sans@400&display=swap";

// A built site whose font files hold the given texts.
function distWith(t, texts) {
  const dir = mkdtempSync(join(tmpdir(), "fonts-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "_astro/fonts"), { recursive: true });
  texts.forEach((text, i) => writeFileSync(join(dir, "_astro/fonts", i + ".woff2"), text));
  return dir;
}

// Answers like Fontshare: a stylesheet that lists files, then the files.
const fakeFetch = (texts) => async (url) => {
  if (url === CSS_URL) {
    return new Response(texts.map((_, i) => `src: url('//cdn.fontshare.com/${i}.woff2') format('woff2'),
      url('//cdn.fontshare.com/${i}.ttf') format('truetype');`).join("\n"));
  }
  const i = /^https:\/\/cdn\.fontshare\.com\/(\d+)\.woff2$/.exec(url)?.[1];
  return i === undefined ? new Response("", { status: 404 }) : new Response(texts[i]);
};

test("fonts identical to Fontshare's pass", async (t) => {
  assert.deepEqual(await checkFonts(distWith(t, ["A"]), CSS_URL, fakeFetch(["A"])), []);
});

test("a changed font file is reported", async (t) => {
  const problems = await checkFonts(distWith(t, ["A!"]), CSS_URL, fakeFetch(["A"]));
  assert.match(problems[0], /not an official Fontshare file/);
});

test("more than 5 font files are reported", async (t) => {
  const texts = ["A", "B", "C", "D", "E", "F"];
  assert.match((await checkFonts(distWith(t, texts), CSS_URL, fakeFetch(texts)))[0], /6 font files/);
});

test("a site without its font is reported", async (t) => {
  assert.match((await checkFonts(distWith(t, []), CSS_URL, fakeFetch(["A"])))[0], /no font files/);
});

test("our own font files pass, and they are small", async (t) => {
  const dir = distWith(t, ["A"]), own = new URL("../src/fonts/", import.meta.url);
  for (const name of ["regular", "bold"]) {
    const bytes = readFileSync(new URL(`jetbrains-mono-${name}.woff2`, own));
    assert.ok(bytes.length < 8 * 1024, name);
    writeFileSync(join(dir, "_astro/fonts", name + ".woff2"), bytes);
  }
  assert.deepEqual(await checkFonts(dir, CSS_URL, fakeFetch(["A"])), []);
  assert.match(readFileSync(new URL("OFL.txt", own), "utf8"), /SIL Open Font License/i);
});
