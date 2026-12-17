import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { tempHome } from "./helpers.mjs";

const bundle = fileURLToPath(new URL("../dist/gh-watch.mjs", import.meta.url));
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

function run(home, args) {
  const env = { PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: join(home, "c"), XDG_STATE_HOME: join(home, "s") };
  return spawnSync(process.execPath, [bundle].concat(args), { env, encoding: "utf8", timeout: 20000 });
}

test("the bundle prints its version", (t) => {
  const r = run(tempHome(t), ["--version"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, pkg.version + "\n");
});

test("the bundle is a runnable script with no package imports", () => {
  const text = readFileSync(bundle, "utf8");
  assert.ok(text.startsWith("#!/usr/bin/env node\n"));
  assert.ok((statSync(bundle).mode & 0o111) !== 0);
  const imports = [...text.matchAll(/^import\s.*?from\s+"([^"]+)"/gm)].map((m) => m[1]);
  assert.ok(imports.length > 0);
  for (const name of imports) assert.match(name, /^node:/, "runtime import " + name);
});

test("the bundle runs add and list in a temp home", (t) => {
  const home = tempHome(t);
  assert.equal(run(home, ["add", "omacom/omarchy"]).status, 0);
  const list = run(home, ["list"]);
  assert.equal(list.stdout, "omacom/omarchy\n");
  const show = run(home, ["show", "--offline"]);
  assert.equal(show.status, 0, show.stderr);
  assert.match(show.stdout, /omacom\/omarchy\s+-\s+-\s+-/);
});
