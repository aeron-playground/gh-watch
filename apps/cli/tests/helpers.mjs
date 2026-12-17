import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../src/main.ts";

// Fails the test if the code under test tries the network when it should not.
export const noNetwork = {
  fetch: async () => { throw new Error("unexpected request"); },
  now: () => 1797500000000,
  sleep: async () => {}
};

export function tempHome(t) {
  const home = mkdtempSync(join(tmpdir(), "gh-watch-cli-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  return home;
}

// Runs the CLI in a temp home and collects what it prints.
export async function cli(t, home, argv, opts = {}) {
  let out = "";
  let err = "";
  const ghCalls = [];
  const code = await main({
    argv,
    env: Object.assign({ XDG_CONFIG_HOME: join(home, "config"), XDG_STATE_HOME: join(home, "state") }, opts.env || {}),
    platform: opts.platform || "linux",
    home,
    isTTY: opts.isTTY || false,
    stdout: (s) => { out += s; },
    stderr: (s) => { err += s; },
    transport: opts.transport || noNetwork,
    runGh: async (args) => { ghCalls.push(args); return opts.gh ? opts.gh(args) : { code: 127, stdout: "" }; }
  });
  return { code, out, err, ghCalls };
}

export const T = 1797500000000;
export const TOKEN = "ghp_" + "a".repeat(36);
export const HOUR = 3600000;
export const ghLogin = () => ({ code: 0, stdout: TOKEN + "\n" });

const iso = (ms) => new Date(ms).toISOString();
const item = (n, pr, createdMs, login, title, mergedMs = null) => ({
  number: n, title, user: { login }, created_at: iso(createdMs), updated_at: iso(mergedMs || createdMs),
  repository_url: "https://api.github.com/repos/omacom/omarchy", pull_request: pr ? { merged_at: mergedMs && iso(mergedMs) } : null
});

// Search answers for omacom/omarchy, picked by what the query asks for.
export const searches = {
  opened: { total_count: 2, incomplete_results: false, items: [
    item(101, true, T - 2 * HOUR, "alice", "Add a widget"), item(102, true, T - 30 * HOUR, "bob", "Fix tray spacing")] },
  merged: { total_count: 1, incomplete_results: false, items: [item(102, true, T - 30 * HOUR, "bob", "Fix tray spacing", T - HOUR)] },
  issues: { total_count: 1, incomplete_results: true, items: [
    item(103, false, T - 3 * HOUR, "carol", "Crash\u009b31m on\u202e boot\u2066")] }
};

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: Object.assign({ "content-type": "application/json" }, headers) });

export function github(url) {
  if (url.endsWith("/rate_limit")) return json({ resources: {
    core: { limit: 5000, remaining: 4999, used: 1, reset: T / 1000 + 3600 },
    search: { limit: 30, remaining: 30, used: 0, reset: T / 1000 + 60 } } });
  if (url.includes("/events")) return json([{ repo: { name: "omacom/omarchy" } }], 200, { etag: '"e1"' });
  const q = decodeURIComponent(new URL(url).searchParams.get("q") || "");
  if (url.includes("/search/issues")) return json(q.includes("is:merged") ? searches.merged : q.includes("is:issue") ? searches.issues : searches.opened);
  return json({ message: "Not Found" }, 404);
}

// A clock that moves only when the code sleeps, starting at the given time.
export function fakeGitHub(route = github, startMs = T) {
  const t = { clock: startMs, calls: [] };
  t.now = () => t.clock;
  t.sleep = async (ms) => { t.clock += ms; };
  t.fetch = async (url, init) => { t.calls.push({ url, headers: init.headers }); return route(url, init); };
  return t;
}
