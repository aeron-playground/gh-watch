import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HOUR, T, TOKEN, cli, fakeGitHub, ghLogin, github, json, tempHome } from "./helpers.mjs";

const ROW = /omacom\/omarchy\s+2\s+1\s+1\+\s+3\+ new/;

// A home that watches omacom/omarchy and has finished one full update.
async function updatedHome(t) {
  const home = tempHome(t);
  await cli(t, home, ["add", "omacom/omarchy"]);
  const gh = fakeGitHub();
  const r = await cli(t, home, [], { transport: gh, gh: ghLogin });
  assert.equal(r.code, 0, r.err);
  return { home, first: r, clock: gh.clock };
}

// Fails on any request, with the clock set to a chosen time.
const offlineAt = (ms) => ({ now: () => ms, sleep: async () => {}, fetch: async () => { throw new Error("unexpected request"); } });

test("show prints counts with lower bounds and new counts", async (t) => {
  const { first } = await updatedHome(t);
  assert.match(first.out, /Last 7 days/);
  assert.match(first.out, /updated just now/);
  assert.match(first.out, /Opened\s+Merged\s+Issues/);
  assert.match(first.out, ROW);
});

test("show --offline sends no request", async (t) => {
  const { home, clock } = await updatedHome(t);
  const r = await cli(t, home, ["--offline"], { transport: offlineAt(clock + 2 * HOUR), gh: ghLogin });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, ROW);
  assert.equal(r.ghCalls.length, 0);
});

test("a second run inside the poll interval sends no requests", async (t) => {
  const { home, clock } = await updatedHome(t);
  const again = fakeGitHub(github, clock + 5000);
  const r = await cli(t, home, ["show"], { transport: again, gh: ghLogin });
  assert.equal(r.code, 0, r.err);
  assert.equal(again.calls.length, 0);
  assert.match(r.out, ROW);
});

test("a paused state sends no requests", async (t) => {
  const home = tempHome(t);
  await cli(t, home, ["add", "omacom/omarchy"]);
  mkdirSync(join(home, "state", "gh-watch"), { recursive: true });
  writeFileSync(join(home, "state", "gh-watch", "state.json"),
    JSON.stringify({ version: 1, pausedUntilMs: T + 10 * 60000, backoffMs: 60000, targets: {} }));
  const r = await cli(t, home, [], { transport: offlineAt(T), gh: ghLogin });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out + r.err, /wait.*10m/);
});

test("a network failure still prints cached numbers", async (t) => {
  const { home, clock } = await updatedHome(t);
  const down = fakeGitHub(() => { throw new TypeError("fetch failed"); }, clock + 2 * HOUR);
  const r = await cli(t, home, [], { transport: down, gh: ghLogin });
  assert.equal(r.code, 0, r.err);
  assert.equal(down.calls.length, 1);
  assert.match(r.out, /omacom\/omarchy\s+2\s+1\s+1\+/);
  assert.match(r.err, /could not reach GitHub/);
});

test("a bad login exits 1 and says how to fix it", async (t) => {
  const home = tempHome(t);
  await cli(t, home, ["add", "omacom/omarchy"]);
  const refused = fakeGitHub((url) => url.endsWith("/rate_limit") ? github(url) : json({ message: "Bad credentials" }, 401));
  const r = await cli(t, home, [], { transport: refused, gh: ghLogin });
  assert.equal(r.code, 1);
  assert.match(r.err, /gh auth login/);
  assert.doesNotMatch(r.out + r.err, new RegExp(TOKEN));
});

test("terminal output drops control characters from GitHub text", async (t) => {
  const { home, clock } = await updatedHome(t);
  const r = await cli(t, home, ["items", "omacom/omarchy", "--offline"], { transport: offlineAt(clock) });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Crash 31m on boot/);
  assert.doesNotMatch(r.out, /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/);
});

test("items lists newest first with links", async (t) => {
  const { home, clock } = await updatedHome(t);
  const r = await cli(t, home, ["items", "OmaCom/Omarchy", "--offline"], { transport: offlineAt(clock) });
  assert.equal(r.code, 0, r.err);
  const lines = r.out.trim().split("\n");
  assert.match(lines[0], /omacom\/omarchy · last 7 days/);
  assert.match(lines[1], /merged\s+#102\s+Fix tray spacing\s+bob\s+1h\s+https:\/\/github\.com\/omacom\/omarchy\/pull\/102/);
  assert.match(lines[2], /opened\s+#101\s+Add a widget\s+alice\s+2h/);
  assert.match(lines[3], /issue\s+#103/);
  assert.match(lines[4], /opened\s+#102/);
  const unwatched = await cli(t, home, ["items", "a/b", "--offline"], { transport: offlineAt(clock) });
  assert.equal(unwatched.code, 1);
  assert.match(unwatched.err, /gh-watch add a\/b/);
});

test("items -n limits the list and says how many more", async (t) => {
  const { home, clock } = await updatedHome(t);
  const r = await cli(t, home, ["items", "omacom/omarchy", "--offline", "-n", "1"], { transport: offlineAt(clock) });
  assert.match(r.out, /#102/);
  assert.doesNotMatch(r.out, /#101/);
  assert.match(r.out, /2 more opened.*https:\/\/github\.com\/search\?q=/);
});

test("--json prints the same numbers", async (t) => {
  const { home, clock } = await updatedHome(t);
  const data = JSON.parse((await cli(t, home, ["--offline", "--json"], { transport: offlineAt(clock) })).out);
  assert.equal(data.window, "7d");
  const row = data.targets[0];
  assert.equal(row.target, "omacom/omarchy");
  assert.equal(row.url, "https://github.com/omacom/omarchy");
  assert.deepEqual(row.opened, { count: 2, lowerBound: false, new: 2 });
  assert.deepEqual(row.issues, { count: 1, lowerBound: true, new: 1 });
  assert.deepEqual(row.new, { count: 3, lowerBound: true });
  const items = JSON.parse((await cli(t, home, ["items", "omacom/omarchy", "--offline", "--json"], { transport: offlineAt(clock) })).out);
  assert.equal(items.items[0].url, "https://github.com/omacom/omarchy/pull/102");
  assert.equal(items.items[0].column, "merged");
});

test("seen resets new counts", async (t) => {
  const { home, clock } = await updatedHome(t);
  assert.equal((await cli(t, home, ["seen"], { transport: offlineAt(clock) })).code, 0);
  const r = await cli(t, home, ["--offline"], { transport: offlineAt(clock + 1000) });
  assert.match(r.out, /omacom\/omarchy\s+2\s+1\s+1\+\s*$/m);
});

test("the window flag picks the last 24 hours", async (t) => {
  const { home, clock } = await updatedHome(t);
  const r = await cli(t, home, ["--offline", "-w", "24h"], { transport: offlineAt(clock) });
  assert.match(r.out, /Last 24 hours/);
  assert.match(r.out, /omacom\/omarchy\s+1\s+1\s+1\+/);
});

test("status reads the rate budget", async (t) => {
  const home = tempHome(t);
  const gh = fakeGitHub();
  const r = await cli(t, home, ["status"], { transport: gh, gh: ghLogin });
  assert.equal(r.code, 0, r.err);
  assert.equal(gh.calls.length, 1);
  assert.match(r.out, /Login: gh/);
  assert.match(r.out, /4999 of 5000/);
  assert.match(r.out, new RegExp(join(home, "config", "gh-watch", "config.json").replace(/[/.]/g, "\\$&")));
});

test("without a login, requests carry no token and a hint shows", async (t) => {
  const home = tempHome(t);
  await cli(t, home, ["add", "omacom/omarchy"]);
  const gh = fakeGitHub();
  const r = await cli(t, home, [], { transport: gh });
  assert.equal(r.code, 0, r.err);
  assert.ok(gh.calls.every((c) => !("Authorization" in c.headers)));
  assert.match(r.err, /60 requests an hour/);
});

test("colors and progress only on a terminal", async (t) => {
  const home = tempHome(t);
  await cli(t, home, ["add", "omacom/omarchy"]);
  const tty = await cli(t, home, [], { transport: fakeGitHub(), gh: ghLogin, isTTY: true });
  assert.match(tty.err, /Updating/);
  assert.match(tty.out, /\u001b\[/);
  const plain = await cli(t, home, ["--offline"], { transport: offlineAt(T), isTTY: true, env: { NO_COLOR: "1" } });
  assert.doesNotMatch(plain.out, /\u001b/);
});

test("show with an empty watch list says how to add one", async (t) => {
  const r = await cli(t, tempHome(t), []);
  assert.equal(r.code, 0);
  assert.match(r.out, /gh-watch add owner\/repo/);
});

test("after a failed check, a run 5 s later sends nothing", async (t) => {
  const home = tempHome(t);
  await cli(t, home, ["add", "omacom/omarchy"]);
  const broken = fakeGitHub((url) => url.endsWith("/rate_limit") ? github(url) : json({ message: "Server Error" }, 500));
  assert.equal((await cli(t, home, [], { transport: broken, gh: ghLogin })).code, 0);
  const again = fakeGitHub(github, broken.clock + 5000);
  const r = await cli(t, home, [], { transport: again, gh: ghLogin });
  assert.equal(again.calls.length, 0);
  assert.match(r.out, /GitHub answered 500/);
});

test("a newly added target is fetched right away", async (t) => {
  const { home, clock } = await updatedHome(t);
  await cli(t, home, ["add", "@dhh", "in", "omacom/omarchy"]);
  const gh = fakeGitHub(github, clock + 5000);
  const r = await cli(t, home, [], { transport: gh, gh: ghLogin });
  assert.ok(gh.calls.length > 0);
  assert.match(r.out, /@dhh in omacom\/omarchy\s+2\s+1\s+1\+/);
});

test("a second run while one is updating sends nothing", async (t) => {
  const home = tempHome(t);
  await cli(t, home, ["add", "omacom/omarchy"]);
  const first = fakeGitHub();
  const second = fakeGitHub();
  const [a, b] = await Promise.all([cli(t, home, [], { transport: first, gh: ghLogin }), cli(t, home, [], { transport: second, gh: ghLogin })]);
  assert.ok(first.calls.length > 0);
  assert.equal(second.calls.length, 0);
  assert.equal(b.code, 0);
  assert.match(b.err, /another gh-watch is updating/);
  assert.match(a.out, /omacom\/omarchy\s+2\s+1\s+1\+/);
});

test("a lock left by a run that died does not block updates", async (t) => {
  const home = tempHome(t);
  await cli(t, home, ["add", "omacom/omarchy"]);
  mkdirSync(join(home, "state", "gh-watch"), { recursive: true });
  writeFileSync(join(home, "state", "gh-watch", "state.json.lock"), JSON.stringify({ pid: 2147483646, atMs: T }));
  const gh = fakeGitHub();
  await cli(t, home, [], { transport: gh, gh: ghLogin });
  assert.ok(gh.calls.length > 0);
});

test("a run right after another keeps a second between requests", async (t) => {
  const home = tempHome(t);
  await cli(t, home, ["add", "omacom/omarchy"]);
  const times = [];
  const a = fakeGitHub((url) => { times.push(a.clock); return github(url); });
  await cli(t, home, [], { transport: a, gh: ghLogin });
  const firstRun = times.length;
  await cli(t, home, ["add", "@dhh", "in", "omacom/omarchy"]);
  const b = fakeGitHub((url) => { times.push(b.clock); return github(url); }, a.clock);
  await cli(t, home, [], { transport: b, gh: ghLogin });
  assert.ok(times.length > firstRun);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 1000, "request " + i + " came too soon");
});
