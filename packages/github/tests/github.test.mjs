import { test } from "node:test";
import assert from "node:assert/strict";
import * as Core from "@gh-watch/core";
import * as G from "../dist/github.mjs";

const T = 1797500000000;
const TOKEN = "ghp_" + "a".repeat(36);
const repo = Core.parseTarget("omacom/omarchy").target;
const rateBody = { resources: {
  core: { limit: 5000, remaining: 4999, used: 1, reset: T / 1000 + 3600 },
  search: { limit: 30, remaining: 30, used: 0, reset: T / 1000 + 60 }
} };
const searchBody = { total_count: 1, incomplete_results: false, items: [] };
const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: Object.assign({ "content-type": "application/json" }, headers) });

// A clock that only moves when the code sleeps, and a fetch that answers from a route table.
function fakeTransport(route) {
  const t = { clock: T, calls: [], sleeps: [] };
  t.now = () => t.clock;
  t.sleep = async (ms) => { t.sleeps.push(ms); t.clock += ms; };
  t.fetch = async (url, init) => {
    t.calls.push({ url, headers: init.headers, at: t.clock });
    return route(url, init);
  };
  return t;
}

function github(url) {
  if (url.endsWith("/rate_limit")) return json(rateBody);
  if (url.includes("/events")) return json([{ repo: { name: "omacom/omarchy" } }], 200, { etag: '"e1"' });
  if (url.includes("/search/issues")) return json(searchBody);
  return json({}, 404);
}

const checkJob = { type: "check", key: repo.key, path: "/repos/omacom/omarchy/events?per_page=1", etag: '"x"' };

test("sends the GitHub headers and the etag", async () => {
  const t = fakeTransport(github);
  const resp = await G.request(checkJob, TOKEN, t);
  assert.equal(resp.ok, true);
  assert.equal(resp.status, 200);
  assert.equal(resp.headers.etag, '"e1"');
  assert.deepEqual(resp.body, [{ repo: { name: "omacom/omarchy" } }]);
  const h = t.calls[0].headers;
  assert.equal(t.calls[0].url, "https://api.github.com/repos/omacom/omarchy/events?per_page=1");
  assert.equal(h["Accept"], "application/vnd.github+json");
  assert.equal(h["X-GitHub-Api-Version"], "2022-11-28");
  assert.equal(h["User-Agent"], "gh-watch");
  assert.equal(h["Authorization"], "Bearer " + TOKEN);
  assert.equal(h["If-None-Match"], '"x"');
});

test("logged-out requests carry no Authorization header", async () => {
  const t = fakeTransport(github);
  await G.request({ type: "rate" }, "", t);
  assert.equal(t.calls[0].url, "https://api.github.com/rate_limit");
  assert.equal("Authorization" in t.calls[0].headers, false);
});

test("a timeout becomes an error answer", async () => {
  const timeout = fakeTransport(() => { throw new DOMException("slow", "TimeoutError"); });
  assert.deepEqual(await G.request(checkJob, TOKEN, timeout), { ok: false, error: "timeout" });
  const down = fakeTransport(() => { throw new TypeError("fetch failed " + TOKEN); });
  const resp = await G.request(checkJob, TOKEN, down);
  assert.deepEqual(resp, { ok: false, error: "network" });
});

test("a body over the cap is refused", async () => {
  const t = fakeTransport(() => new Response("x".repeat(G.MAX_BYTES + 1), { status: 200 }));
  assert.deepEqual(await G.request(checkJob, TOKEN, t), { ok: false, error: "too-large" });
});

test("a 304 answer keeps its status and has no body", async () => {
  const t = fakeTransport(() => new Response(null, { status: 304, headers: { "x-poll-interval": "60" } }));
  const resp = await G.request(checkJob, TOKEN, t);
  assert.equal(resp.status, 304);
  assert.equal(resp.body, null);
  assert.equal(resp.headers["x-poll-interval"], "60");
});

test("redirects are followed only within the API", async () => {
  const moved = fakeTransport((url) => url.includes("/repositories/1/")
    ? json([{ repo: { name: "omacom/omarchy-next" } }])
    : new Response(null, { status: 301, headers: { location: "https://api.github.com/repositories/1/events?per_page=1" } }));
  const resp = await G.request(checkJob, TOKEN, moved);
  assert.equal(resp.status, 200);
  assert.equal(moved.calls.length, 2);
  assert.equal(moved.calls[1].headers["Authorization"], "Bearer " + TOKEN);

  const away = fakeTransport(() => new Response(null, { status: 302, headers: { location: "https://example.com/x" } }));
  const out = await G.request(checkJob, TOKEN, away);
  assert.equal(out.status, 302);
  assert.equal(away.calls.length, 1);
});

test("refresh waits the core's gaps between requests", async () => {
  const t = fakeTransport(github);
  const out = await G.refresh({ state: Core.emptyState(), targets: [repo], token: TOKEN, transport: t });
  assert.deepEqual(t.calls.map((c) => c.at - T), [0, 1000, 2000, 4500, 7000, 8000]);
  assert.equal(out.run.outcome, "");
  assert.equal(out.run.cost, 4);
  assert.equal(out.state.updatedMs, T + 8000);
  assert.equal(out.state.targets[repo.key].columns.merged.total, 1);
  assert.equal(out.nextRefreshAtMs, T + 8000 + 60000);
});

test("refresh stops at a 401", async () => {
  const t = fakeTransport((url) => url.endsWith("/rate_limit") ? json(rateBody) : json({ message: "Bad credentials" }, 401));
  const out = await G.refresh({ state: Core.emptyState(), targets: [repo], token: TOKEN, transport: t });
  assert.equal(out.run.outcome, "auth-failed");
  assert.equal(t.calls.length, 2);
  assert.equal(out.state.updatedMs, 0);
});

test("refresh with nothing to do sends nothing", async () => {
  const first = fakeTransport(github);
  const done = await G.refresh({ state: Core.emptyState(), targets: [repo], token: TOKEN, transport: first });
  const again = fakeTransport(github);
  again.clock = first.clock + 5000;
  await G.refresh({ state: done.state, targets: [repo], token: TOKEN, transport: again, previous: done.run });
  assert.equal(again.calls.length, 0);
});

test("progress reports done and remaining", async () => {
  const seen = [];
  const t = fakeTransport(github);
  await G.refresh({ state: Core.emptyState(), targets: [repo], token: TOKEN, transport: t,
    onProgress: (done, left) => seen.push([done, left]) });
  assert.deepEqual(seen, [[1, 2], [2, 4], [3, 3], [4, 2], [5, 1], [6, 0]]);
});

test("a refresh with nothing new costs a request only without a login", async () => {
  const first = await G.refresh({ state: Core.emptyState(), targets: [repo], token: TOKEN, transport: fakeTransport(github) });
  for (const [token, cost] of [[TOKEN, 0], ["", 1]]) {
    const quiet = fakeTransport((url) => url.includes("/events") ? new Response(null, { status: 304 }) : github(url));
    quiet.clock += 120000; // within a minute it would send nothing
    const again = await G.refresh({ state: first.state, targets: [repo], token, transport: quiet });
    assert.equal(quiet.calls.length, 3); // two free rate checks around the one that asks "anything new?"
    assert.equal(again.run.cost, cost);
  }
});

test("a down network costs one request", async () => {
  const t = fakeTransport(() => { throw new TypeError("fetch failed"); });
  const out = await G.refresh({ state: Core.emptyState(), targets: [repo], token: TOKEN, transport: t });
  assert.equal(t.calls.length, 1);
  assert.equal(out.run.outcome, "offline");
  assert.equal(out.state.updatedMs, 0);
});
