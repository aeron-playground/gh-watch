import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { cli, tempHome } from "./helpers.mjs";
import { configPath, statePath } from "../src/paths.ts";
import { resolveToken } from "../src/auth.ts";

const TOKEN = "ghp_" + "a".repeat(36);
const config = (home) => JSON.parse(readFileSync(join(home, "config", "gh-watch", "config.json"), "utf8"));

test("add saves the target in the user's casing", async (t) => {
  const home = tempHome(t);
  const r = await cli(t, home, ["add", "OmaCom/Omarchy"]);
  assert.equal(r.code, 0);
  assert.match(r.out, /Watching OmaCom\/Omarchy/);
  assert.deepEqual(config(home).targets, ["OmaCom/Omarchy"]);
});

test("add takes a person in a repo as three words", async (t) => {
  const home = tempHome(t);
  await cli(t, home, ["add", "@dhh", "in", "omacom/omarchy", "@jaredpalmer"]);
  assert.deepEqual(config(home).targets, ["@dhh in omacom/omarchy", "@jaredpalmer"]);
});

test("add refuses a duplicate and the 21st", async (t) => {
  const home = tempHome(t);
  await cli(t, home, ["add", "a/b"]);
  const dup = await cli(t, home, ["add", "A/B"]);
  assert.equal(dup.code, 1);
  assert.match(dup.err, /Already watching A\/B/);
  const many = [];
  for (let i = 0; i < 19; i++) many.push("o/r" + i);
  assert.equal((await cli(t, home, ["add"].concat(many))).code, 0);
  const over = await cli(t, home, ["add", "o/one-too-many"]);
  assert.equal(over.code, 1);
  assert.match(over.err, /up to 20/);
  assert.equal(config(home).targets.length, 20);
});

test("add explains a target it cannot read", async (t) => {
  const home = tempHome(t);
  const r = await cli(t, home, ["add", "not a target"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /owner\/repo/);
});

test("remove matches any casing", async (t) => {
  const home = tempHome(t);
  await cli(t, home, ["add", "Foo/Bar", "@Dhh"]);
  assert.equal((await cli(t, home, ["remove", "foo/bar"])).code, 0);
  assert.deepEqual(config(home).targets, ["@Dhh"]);
  const again = await cli(t, home, ["remove", "foo/bar"]);
  assert.equal(again.code, 1);
  assert.match(again.err, /Not watching foo\/bar/);
});

test("list prints targets in order", async (t) => {
  const home = tempHome(t);
  await cli(t, home, ["add", "b/b", "a/a"]);
  assert.equal((await cli(t, home, ["list"])).out, "b/b\na/a\n");
  assert.deepEqual(JSON.parse((await cli(t, home, ["list", "--json"])).out), ["b/b", "a/a"]);
  const empty = await cli(t, tempHome(t), ["list"]);
  assert.match(empty.out, /gh-watch add/);
});

test("window saves 24h or 7d", async (t) => {
  const home = tempHome(t);
  assert.equal((await cli(t, home, ["window"])).out, "7d\n");
  assert.equal((await cli(t, home, ["window", "24h"])).code, 0);
  assert.equal(config(home).window, "24h");
  assert.equal((await cli(t, home, ["window"])).out, "24h\n");
  assert.equal((await cli(t, home, ["window", "3d"])).code, 2);
});

test("a corrupt config is reported, not replaced", async (t) => {
  const home = tempHome(t);
  const dir = join(home, "config", "gh-watch");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "config.json"), "{bad");
  const r = await cli(t, home, ["add", "x/y"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /config\.json/);
  assert.equal(readFileSync(join(dir, "config.json"), "utf8"), "{bad");
  assert.equal((await cli(t, home, ["list"])).code, 1);
});

test("files land in XDG folders", () => {
  const env = { XDG_CONFIG_HOME: "/c", XDG_STATE_HOME: "/s" };
  assert.equal(configPath(env, "linux", "/h"), "/c/gh-watch/config.json");
  assert.equal(statePath(env, "linux", "/h"), "/s/gh-watch/state.json");
  assert.equal(configPath({}, "darwin", "/h"), "/h/.config/gh-watch/config.json");
  assert.equal(statePath({}, "linux", "/h"), "/h/.local/state/gh-watch/state.json");
  const win = { APPDATA: "C:\\Users\\a\\AppData\\Roaming", LOCALAPPDATA: "C:\\Users\\a\\AppData\\Local" };
  assert.match(configPath(win, "win32", "C:\\Users\\a"), /Roaming[\\/]gh-watch[\\/]config\.json$/);
  assert.match(statePath(win, "win32", "C:\\Users\\a"), /Local[\\/]gh-watch[\\/]state\.json$/);
  assert.equal(configPath({ XDG_CONFIG_HOME: "relative" }, "linux", "/h"), "/h/.config/gh-watch/config.json");
});

test("GH_TOKEN wins over gh", async () => {
  const calls = [];
  const io = { env: { GH_TOKEN: TOKEN }, stderr: () => {}, runGh: async (a) => { calls.push(a); return { code: 0, stdout: "x" }; } };
  assert.deepEqual(await resolveToken(io), { token: TOKEN, source: "GH_TOKEN" });
  assert.equal(calls.length, 0);
});

test("a malformed GH_TOKEN is ignored without printing it", async () => {
  let err = "";
  const io = { env: { GH_TOKEN: "secret-value with spaces" }, stderr: (s) => { err += s; },
    runGh: async () => ({ code: 0, stdout: TOKEN + "\n" }) };
  assert.deepEqual(await resolveToken(io), { token: TOKEN, source: "gh" });
  assert.match(err, /GH_TOKEN/);
  assert.doesNotMatch(err, /secret-value/);
});

test("no gh means no login", async () => {
  const io = { env: {}, stderr: () => {}, runGh: async () => ({ code: 127, stdout: "" }) };
  assert.deepEqual(await resolveToken(io), { token: "", source: "none" });
  const junk = { env: {}, stderr: () => {}, runGh: async () => ({ code: 0, stdout: "not a token at all\n" }) };
  assert.deepEqual(await resolveToken(junk), { token: "", source: "none" });
});

test("usage errors exit 2", async (t) => {
  const home = tempHome(t);
  for (const argv of [["frobnicate"], ["--nope"], ["items"], ["add"], ["show", "-w", "3d"]]) {
    const r = await cli(t, home, argv);
    assert.equal(r.code, 2, argv.join(" "));
    assert.match(r.err, /gh-watch --help/);
  }
  assert.equal(existsSync(join(home, "config")), false);
});

test("--version and --help", async (t) => {
  const home = tempHome(t);
  assert.match((await cli(t, home, ["--version"])).out, /^\d+\.\d+\.\d+|dev/);
  const help = await cli(t, home, ["--help"]);
  assert.equal(help.code, 0);
  assert.match(help.out, /gh-watch add <target>/);
});
