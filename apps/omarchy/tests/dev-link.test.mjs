import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/dev-link.sh", import.meta.url));

// A fake home with an installed plugin folder and a built dist folder.
function setup(t) {
  const home = mkdtempSync(join(tmpdir(), "dev-link-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const plugin = join(home, ".config/omarchy/plugins/aeron-gh.github-watch");
  const backup = join(home, ".local/state/gh-watch/installed-plugin");
  const dist = join(home, "dist");
  mkdirSync(plugin, { recursive: true });
  writeFileSync(join(plugin, "manifest.json"), "installed");
  mkdirSync(dist);
  writeFileSync(join(dist, "manifest.json"), "built");
  const run = (cmd, distDir = dist) =>
    spawnSync("bash", [script, cmd], { encoding: "utf8", env: { ...process.env, HOME: home, DEV_LINK_DIST: distDir } });
  return { home, plugin, backup, dist, run };
}

test("link moves the installed folder aside and links the build", (t) => {
  const s = setup(t);
  const r = s.run("link");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /omarchy restart shell/);
  assert.ok(lstatSync(s.plugin).isSymbolicLink());
  assert.equal(readlinkSync(s.plugin), s.dist);
  assert.equal(readFileSync(join(s.backup, "manifest.json"), "utf8"), "installed");
  assert.equal(s.run("status").stdout.trim(), "linked");
});

test("linking twice says Already linked", (t) => {
  const s = setup(t);
  s.run("link");
  const r = s.run("link");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Already linked/);
});

test("link refuses when a backup already exists", (t) => {
  const s = setup(t);
  mkdirSync(s.backup, { recursive: true });
  writeFileSync(join(s.backup, "manifest.json"), "older");
  const r = s.run("link");
  assert.notEqual(r.status, 0);
  assert.equal(lstatSync(s.plugin).isSymbolicLink(), false);
  assert.equal(readFileSync(join(s.backup, "manifest.json"), "utf8"), "older");
});

test("restore brings the installed folder back", (t) => {
  const s = setup(t);
  s.run("link");
  const r = s.run("restore");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Restored/);
  assert.equal(lstatSync(s.plugin).isSymbolicLink(), false);
  assert.equal(readFileSync(join(s.plugin, "manifest.json"), "utf8"), "installed");
  assert.equal(existsSync(s.backup), false);
  assert.equal(s.run("status").stdout.trim(), "installed");
});

test("link needs a built dist", (t) => {
  const s = setup(t);
  const empty = join(s.home, "empty");
  mkdirSync(empty);
  const r = s.run("link", empty);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /pnpm build/);
  assert.equal(lstatSync(s.plugin).isSymbolicLink(), false);
});
