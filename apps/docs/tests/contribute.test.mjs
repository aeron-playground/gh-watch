// The two pages for contributors: the words behind each picture, and the numbers in them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GIT } from "../src/contribute/git.ts";
import { LINUX } from "../src/contribute/linux.ts";
import { element, read, visibleText } from "./dist.mjs";

const PAGES = { git: GIT, linux: LINUX };
const kind = (pictures, name) => pictures.find((p) => p.draw.kind === name).draw;
const sum = (list) => list.reduce((a, b) => a + b, 0);

for (const [name, pictures] of Object.entries(PAGES)) {
  test(`${name}: every id is used once, and each part that is drawn has its words`, () => {
    const ids = pictures.flatMap((p) => [p.id, ...p.parts.map((part) => `${p.id}-${part.id}`)]);
    assert.equal(pictures.length, 13);
    assert.equal(new Set(ids).size, ids.length);
    for (const p of pictures) {
      const parts = new Set(p.parts.map((part) => part.id));
      for (const [, part] of JSON.stringify(p.draw).matchAll(/"part":"([^"]+)"/g)) assert.ok(parts.has(part), `${p.id}: no words for ${part}`);
    }
  });

  test(`${name}: the words are short, and the links are safe`, () => {
    for (const p of pictures) for (const part of p.parts) {
      assert.ok(part.text.length <= 240, `${p.id}-${part.id} has ${part.text.length} letters`);
      for (const [text, url] of part.links ?? []) assert.ok(text && (url.startsWith("https://") || url === "../git/"), url);
    }
  });

  test(`${name}: all words are on the page, also without scripts`, () => {
    const html = read(`learn/contribute/${name}/index.html`), words = visibleText(element(html, "main"));
    for (const p of pictures) for (const text of [p.ask, p.menu, ...p.parts.map((part) => part.name)]) assert.ok(words.includes(text), text);
    assert.equal(html.match(/<h1\b/g).length, 1);
    assert.match(html, /<meta name="description" content="[^"]{50,160}"/);
  });

  test(`${name}: the links in the picture of all links do not repeat`, () => {
    const urls = kind(pictures, "links").groups.flatMap((g) => g.links.map(([, url]) => url));
    assert.equal(new Set(urls).size, urls.length);
  });
}

test("the numbers in the pictures add up to the numbers in the words", () => {
  const [git, linux] = [GIT, LINUX].map((p) => sum(kind(p, "weeks").phases.flatMap((phase) => phase.weeks)));
  assert.deepEqual([git, linux], [707, 23_816]);
  assert.match(GIT.find((p) => p.id === "calendar").hint, /^707 changes/);
  assert.match(LINUX.find((p) => p.id === "calendar").hint, /^23,816 changes/);
  const people = kind(GIT, "people");
  assert.equal(sum(people.day.pieces.map(([, share]) => share)), 100);
  assert.equal(sum(people.crowd.kinds.map((k) => k.count)), 161);
  const [task, status] = GIT.filter((p) => p.draw.kind === "squares");
  assert.equal(sum(task.draw.rows.map((row) => row.links.length)), 61);
  assert.equal(sum(status.draw.rows.map((row) => row.count)), 113);
});

test("a number that a sentence repeats is the same as in the picture", () => {
  const number = (text) => Number(text.replaceAll(",", "")), words = JSON.stringify([GIT, LINUX]);
  const rounds = [GIT, LINUX].map((p) => kind(p, "weeks").phases.map((phase) => phase.weeks));
  const spans = rounds.map((weeks) => `${sum(weeks.flat())} in ${weeks.flat().length}`);
  for (const [text, all, time] of words.matchAll(/([\d,]+) changes in (\d+) weeks/g)) assert.ok(spans.includes(`${number(all)} in ${time}`), text);
  // The changes of the first weeks, and of the person with the most changes in Git 2.98.
  const shares = [...rounds.map((weeks) => `${sum(weeks[0])} of ${sum(weeks.flat())}`), "153 of 707"];
  const said = [...words.matchAll(/([\d,]+) of the ([\d,]+)/g)];
  assert.ok(said.length >= 3);
  for (const [text, part, all] of said) assert.ok(shares.includes(`${number(part)} of ${number(all)}`), text);
  const boxes = kind(LINUX, "flow").columns[0].boxes, more = Number.parseInt(boxes.at(-1).name, 10);
  const takers = [...words.matchAll(/(\d+) people took changes/g)];
  assert.ok(takers.length > 1);
  for (const [text, people] of takers) assert.equal(Number(people), boxes.length - 1 + more, text);
});

test("the learn page and the guide lead to both pages", () => {
  for (const from of ["learn/index.html", "guide/contributing/index.html"]) for (const name of Object.keys(PAGES)) {
    assert.match(element(read(from), "main"), new RegExp(`href="[^"]*learn/contribute/${name}/"`), `${from} to ${name}`);
  }
});
