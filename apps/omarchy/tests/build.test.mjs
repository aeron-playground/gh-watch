import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const app = fileURLToPath(new URL("..", import.meta.url));
const dist = join(app, "dist");
const json = (p) => JSON.parse(readFileSync(p, "utf8"));

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

const paths = existsSync(dist) ? walk(dist) : [];
const files = paths.map((p) => relative(dist, p)).sort();
const qml = files.filter((f) => f.endsWith(".qml")).map((f) => ({ name: f, text: readFileSync(join(dist, f), "utf8") }));

test("dist holds exactly the release files", () => {
  const expected = ["LICENSE", "Panel.qml", "README.md", "Service.qml", "core.mjs", "manifest.json", "preview.png"]
    .concat(readdirSync(join(app, "ui")).map((f) => "ui/" + f))
    .concat(readdirSync(join(app, "i18n")).map((f) => "i18n/" + f));
  assert.deepEqual(files, expected.sort());
});

test("manifest version comes from package.json", () => {
  const source = json(join(app, "manifest.json"));
  const built = json(join(dist, "manifest.json"));
  assert.equal(source.version, undefined);
  assert.equal(built.version, json(join(app, "package.json")).version);
  assert.deepEqual(Object.keys(built).slice(0, 4), ["schemaVersion", "id", "name", "version"]);
  const { version, ...rest } = built;
  assert.deepEqual(rest, source);
});

test("QML imports the core module", () => {
  for (const f of files) assert.doesNotMatch(readFileSync(join(dist, f), "latin1"), /Model\.js/, f);
  const text = (name) => qml.find((f) => f.name === name).text;
  assert.match(text("Panel.qml"), /^import "core\.mjs" as Model$/m);
  assert.match(text("Service.qml"), /^import "core\.mjs" as Model$/m);
  assert.match(text("ui/TargetRow.qml"), /^import "\.\.\/core\.mjs" as Model$/m);
});

test("every Model name used in QML is a core function", async () => {
  const core = await import(pathToFileURL(join(dist, "core.mjs")).href);
  const names = new Set(qml.flatMap((f) => [...f.text.matchAll(/\bModel\.([A-Za-z_]+)/g)].map((m) => m[1])));
  assert.ok(names.size > 20, "found only " + names.size + " names");
  for (const name of names) assert.equal(typeof core[name], "function", "Model." + name);
});

test("dist has no symlinks", () => {
  for (const p of paths) assert.equal(lstatSync(p).isSymbolicLink(), false, p);
});

test("copied files match their source byte for byte", () => {
  const core = fileURLToPath(import.meta.resolve("@gh-watch/core"));
  for (const f of files) {
    if (f === "manifest.json") continue;
    const source = f === "core.mjs" ? core : join(app, f);
    assert.ok(readFileSync(join(dist, f)).equals(readFileSync(source)), f + " differs from its source");
  }
});
