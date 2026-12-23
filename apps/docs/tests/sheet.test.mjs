import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SMALL, keyboardRoom } from "../src/learn/sheet.ts";

test("the styles and the code mean the same small screens", () => {
  const css = readFileSync(new URL("../src/styles/phone.css", import.meta.url), "utf8");
  assert.equal(/@media (.+) \{/.exec(css)[1], SMALL);
});

const seen = (height, offsetTop = 0, scale = 1) => ({ height, offsetTop, scale });

test("the room a keyboard takes is what is hidden at the bottom of the page", () => {
  assert.equal(keyboardRoom(844, seen(844)), 0);
  assert.equal(keyboardRoom(844, seen(508)), 336);
  assert.equal(keyboardRoom(844, seen(500, 40)), 304); // the page is pushed up a little
});

test("the browser's own bar is not a keyboard", () => {
  assert.equal(keyboardRoom(844, seen(800)), 0);
  assert.equal(keyboardRoom(800, seen(844)), 0);
});

test("a page zoomed with two fingers is not a keyboard", () => {
  assert.equal(keyboardRoom(844, seen(422, 100, 2)), 0);
});
