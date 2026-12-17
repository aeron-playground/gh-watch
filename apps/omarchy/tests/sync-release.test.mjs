import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/sync-release.sh", import.meta.url));
// Fixed identity and no user config, so a signing or hook setting cannot change the result.
const env = {
  ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@example.com"
};
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();

function write(dir, files) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
}

const manifest = (version, id = "aeron-gh.github-watch") => JSON.stringify({ schemaVersion: 1, id, name: "GitHub Watch", version }) + "\n";
const released = {
  "manifest.json": manifest("0.1.0"), "Model.js": "var x = 1\n", "tests/a.test.mjs": "// old\n",
  "README.md": "readme\n", "LICENSE": "license\n", "preview.png": "png\n"
};
const build = {
  "manifest.json": manifest("0.2.0"), "core.mjs": "export const x = 1;\n", "Panel.qml": "// panel\n",
  "README.md": "readme 2\n", "LICENSE": "license\n", "preview.png": "png\n"
};

// A release repo at v0.1.0 plus a build folder, both in a temp dir removed after the test.
function setup(t, buildFiles = build, extraEnv = {}) {
  const dir = mkdtempSync(join(tmpdir(), "sync-release-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const rel = join(dir, "release");
  const out = join(dir, "build");
  mkdirSync(rel);
  mkdirSync(out);
  git(rel, "init", "-q", "-b", "main");
  write(rel, released);
  git(rel, "add", "-A");
  git(rel, "commit", "-q", "-m", "Release 0.1.0");
  git(rel, "tag", "-a", "v0.1.0", "-m", "v0.1.0");
  write(out, buildFiles);
  const run = () => spawnSync("bash", [script, out, rel], { env: { ...env, ...extraEnv }, encoding: "utf8" });
  return { rel, out, run, head: git(rel, "rev-parse", "HEAD") };
}

test("adds one release commit on top of the old head", (t) => {
  const s = setup(t);
  const r = s.run();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(git(s.rel, "rev-parse", "HEAD^"), s.head);
  assert.equal(git(s.rel, "log", "-1", "--format=%s"), "Release 0.2.0");
  assert.deepEqual(git(s.rel, "ls-files").split("\n").sort(), Object.keys(build).sort());
  assert.equal(git(s.rel, "cat-file", "-t", "v0.2.0"), "tag");
  assert.equal(git(s.rel, "rev-parse", "v0.2.0^{commit}"), git(s.rel, "rev-parse", "HEAD"));
  assert.equal(git(s.rel, "status", "--porcelain"), "");
  assert.match(r.stdout, /push/);
});

test("does nothing when the build matches the release", (t) => {
  const s = setup(t, released);
  const r = s.run();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /No changes to release/);
  assert.equal(git(s.rel, "rev-parse", "HEAD"), s.head);
  assert.equal(git(s.rel, "tag", "-l"), "v0.1.0");
});

test("refuses a version that is already tagged", (t) => {
  const s = setup(t, { ...build, "manifest.json": manifest("0.1.0") });
  const r = s.run();
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /v0\.1\.0 is already released/);
  assert.equal(git(s.rel, "rev-parse", "HEAD"), s.head);
  assert.equal(git(s.rel, "status", "--porcelain"), "");
});

test("refuses a dirty release checkout", (t) => {
  const s = setup(t);
  writeFileSync(join(s.rel, "README.md"), "local edit\n");
  const r = s.run();
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /not clean/);
  assert.equal(git(s.rel, "rev-parse", "HEAD"), s.head);
});

test("refuses a build missing preview.png", (t) => {
  const { "preview.png": _, ...noPreview } = build;
  const s = setup(t, noPreview);
  const r = s.run();
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /preview\.png/);
  assert.equal(git(s.rel, "rev-parse", "HEAD"), s.head);
});

test("refuses a build that contains a symlink", (t) => {
  const s = setup(t);
  symlinkSync("Panel.qml", join(s.out, "Link.qml"));
  const r = s.run();
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /symlink/);
  assert.equal(git(s.rel, "rev-parse", "HEAD"), s.head);
});

test("refuses a build whose plugin id differs from the release", (t) => {
  const s = setup(t, { ...build, "manifest.json": manifest("0.2.0", "someone.github-watch") });
  const r = s.run();
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /id/);
  assert.equal(git(s.rel, "rev-parse", "HEAD"), s.head);
});

test("refuses a required file that git would ignore", (t) => {
  const config = mkdtempSync(join(tmpdir(), "sync-release-xdg-"));
  t.after(() => rmSync(config, { recursive: true, force: true }));
  write(config, { "git/ignore": "preview.png\n" });
  const s = setup(t, build, { XDG_CONFIG_HOME: config });
  const r = s.run();
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /preview\.png/);
  assert.equal(git(s.rel, "rev-parse", "HEAD"), s.head);
});
