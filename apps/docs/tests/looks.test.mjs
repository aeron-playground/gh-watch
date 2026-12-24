// The themes of the site: real ones, and readable in every combination that the pages use.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LOOKS, LOOKS_CSS } from "../src/lib/looks.ts";
import { filesIn } from "../scripts/html.mjs";
import { dist, read, visibleText } from "./dist.mjs";

const light = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

test("every text can be read on every background, in each theme", () => {
  for (const { name, colors: c } of LOOKS) {
    for (const back of ["bg", "deep", "up"]) for (const text of ["fg", "hi", "dim", "ac", "ora", "grn", "red"]) {
      if (back === "up" && text !== "fg" && text !== "hi") continue; // a row under the mouse shows its text in fg or hi
      assert.ok(contrast(c[text], c[back]) >= 4.5, `${name}: ${text} on ${back} is ${contrast(c[text], c[back]).toFixed(2)}`);
    }
    for (const [text, back] of [["bg", "ac"], ["bg", "hi"], ["deep", "red"]]) assert.ok(contrast(c[text], c[back]) >= 4.5, `${name}: ${text} on ${back} is ${contrast(c[text], c[back]).toFixed(2)}`);
    assert.ok(contrast(c.line, c.deep) >= 1.5, `${name}: the border of a window`);
  }
});

test("a visitor without a choice gets a dark or a light theme, as their system asks", () => {
  assert.ok(!LOOKS[0].light && LOOKS[1].light);
  assert.match(LOOKS_CSS, new RegExp(`^:root\\{--bg:${LOOKS[0].colors.bg}`));
  assert.match(LOOKS_CSS, new RegExp(`prefers-color-scheme:light\\)\\{:root\\{--bg:${LOOKS[1].colors.bg}`));
});

test("the pages carry all themes, so a change needs no download", () => {
  for (const page of ["index.html", "learn/index.html"]) for (const { id } of LOOKS) assert.ok(read(page).includes(`:root[data-look="${id}"]`), `${page}: ${id}`);
});

test("in every theme your commits do not look like the commits of other people", () => {
  const lab = (hex) => { // a colour as the eye sees it: equal steps look equally big
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    const [x, y, z] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883].map((t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116));
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  for (const { id, colors } of LOOKS) {
    const you = lab(colors.ora), apart = Math.hypot(...lab(colors.them).map((v, i) => v - you[i]));
    assert.ok(apart > 35, `${id}: ${apart.toFixed(0)}`);
  }
});

test("no lesson names a colour or a dot, because each theme has its own colours and commits are squares", () => {
  const folder = new URL("../src/learn/lessons/", import.meta.url);
  for (const file of filesIn(fileURLToPath(folder), ".ts")) {
    const texts = readFileSync(new URL(file, folder), "utf8").replace(/\/\/.*$/gm, "");
    assert.doesNotMatch(texts, /\b(blue|orange|green|yellow|purple|circle|dots?)\b/i, file);
  }
});

test("no page of the book names a colour, because each theme has its own", () => {
  const root = fileURLToPath(dist("learn/git/"));
  for (const file of filesIn(root, ".html")) assert.doesNotMatch(visibleText(read(`learn/git/${file}`)), /\b(blue|orange|green|yellow|dot is)\b/i, file);
});
