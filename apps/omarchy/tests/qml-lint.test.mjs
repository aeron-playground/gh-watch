import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;

function qmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith(".") || ["tests", "dist", "node_modules", "scripts"].includes(e.name)) return [];
    const p = join(dir, e.name);
    return e.isDirectory() ? qmlFiles(p) : e.name.endsWith(".qml") ? [p] : [];
  });
}

const files = qmlFiles(root).map((p) => ({ name: relative(root, p), text: readFileSync(p, "utf8") }));

test("only ui/PlainText.qml declares a raw Text", () => {
  for (const f of files) {
    if (f.name === "ui/PlainText.qml") continue;
    assert.doesNotMatch(f.text, /(^|[^A-Za-z.])Text\s*\{/m, f.name + " uses a bare Text; use PlainText");
  }
});

test("links are only opened with URLs built by the core", () => {
  for (const f of files) {
    for (const m of f.text.matchAll(/Qt\.openUrlExternally\(([^)]*)/g)) {
      assert.match(m[1].trim(), /^Model\./, f.name + ": " + m[0]);
    }
  }
});

test("no QML file shows GitHub text through a rich text format", () => {
  for (const f of files) assert.doesNotMatch(f.text, /Text\.(RichText|StyledText|AutoText|MarkdownText)/, f.name);
});
