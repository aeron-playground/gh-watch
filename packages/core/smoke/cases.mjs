// Calls run in both QML and Node; keep this file free of syntax newer than ES2016.
import * as M from "./core.mjs";

const T = 1797500000000;
const HOUR = 3600000;

function resp(status, headers, body) {
  return { ok: true, status: status, headers: headers, body: body, bodyText: body ? JSON.stringify(body) : "" };
}

function item(n, pr, created, updated, merged, login, title) {
  return {
    number: n, title: title, user: { login: login }, created_at: created, updated_at: updated,
    repository_url: "https://api.github.com/repos/omacom/omarchy", pull_request: pr ? { merged_at: merged } : null
  };
}

const opened = { total_count: 3, incomplete_results: false, items: [
  item(4101, true, "2026-12-17T09:15:00Z", "2026-12-17T09:15:00Z", null, "dhh", "Add a bar widget for GitHub"),
  item(4102, true, "2026-12-16T22:40:12Z", "2026-12-17T08:01:59.123Z", "2026-12-17T08:01:59Z", "ryanrhughes", "Fix tray spacing"),
  item(4103, false, "2026-12-11T06:00:00Z", "2026-12-12T06:00:00Z", null, "someone", "Wifi \u0007menu\ncloses \u00e9arly")
] };
const merged = { total_count: 150, incomplete_results: true, items: [
  item(4102, true, "2026-12-16T22:40:12Z", "2026-12-17T08:01:59Z", "2026-12-17T08:01:59Z", "ryanrhughes", "Fix tray spacing")
] };

const raw200 = "HTTP/2.0 200 OK\r\netag: \"abc\"\r\nx-ratelimit-remaining: 4999\r\nx-ratelimit-reset: 1797503600\r\n" +
  "x-poll-interval: 60\r\n\r\n{\"total_count\":1,\"items\":[]}";
const raw304 = "HTTP/1.1 100 Continue\n\nHTTP/2.0 304 Not Modified\netag: \"abc\"\n\n";
const raw403 = "HTTP/2.0 403 Forbidden\r\nretry-after: 30\r\n\r\n{\"message\":\"You have exceeded a secondary rate limit\"}";

export function run() {
  const out = {};
  const t1 = M.parseTarget("omacom/omarchy").target;
  const t2 = M.parseTarget("@dhh in omacom/omarchy").target;
  out.parseRepo = M.parseTarget("  omacom/omarchy ");
  out.parseUser = M.parseTarget("@DHH");
  out.parseUserInRepo = M.parseTarget("@dhh in omacom/omarchy");
  out.parseBad = [M.parseTarget(""), M.parseTarget("not a target!"), M.parseTarget("a/b/c"), M.parseTarget("@-bad")];
  const added = M.addTarget(["omacom/omarchy"], "@dhh");
  out.add = [added, M.addTarget(["omacom/omarchy"], "OMACOM/omarchy")];
  out.remove = M.removeTarget(["omacom/omarchy", "@dhh"], "omacom/omarchy");
  out.restore = M.restoreTarget(["@dhh"], "omacom/omarchy", 0);
  out.urls = [M.targetUrl(t1), M.targetUrl(t2), M.searchHtmlUrl(t2, "merged", M.windowSince("24h", T))];
  out.itemUrl = [M.itemUrl({ url: "https://github.com/a/b/pull/1" }), M.itemUrl({ url: "javascript:alert(1)" }), M.itemUrl(null)];
  out.http200 = M.parseHttpResponse(raw200, 100000);
  out.http304 = M.parseHttpResponse(raw304, 100000);
  const r403 = M.parseHttpResponse(raw403, 100000);
  out.http403 = r403;
  out.pause403 = M.nextPause(r403.status, r403.headers, r403.bodyText, 0, T);
  out.pauseBackoff = M.nextPause(429, {}, "", 60000, T);
  out.rate = M.parseRateLimit({ resources: { core: { limit: 5000, remaining: 4990, used: 10, reset: 1797503600 },
    search: { limit: 30, remaining: 2, used: 28, reset: 1797500030 } } });
  out.gate = [M.searchBudgetGate(out.rate, T), M.searchBudgetGate(out.rate, T + 60000)];
  out.times = [M.parseTime("2026-12-17T10:00:00Z"), M.parseTime("2026-12-17T08:01:59.123Z"), M.parseTime("nope")];
  out.iso = [M.isoSeconds(T + 123), M.windowSince("24h", T), M.windowSince("7d", T)];
  out.sanitize = [M.sanitizeText("a\u0000b\n\tc  d", 200), M.sanitizeText("x".repeat(250), 200).length];
  const plan = M.planRefresh(M.emptyState(), [t1, t2], false, T);
  out.plan = plan.jobs;
  let s = plan.state;
  const checked = M.applyCheck(s, t1, M.parseHttpResponse(raw200, 100000), T);
  out.checkJobs = checked.jobs.map(function(j) { return j.column; });
  s = checked.state;
  s = M.applySearch(s, t1, "opened", resp(200, {}, opened), T);
  s = M.applySearch(s, t1, "merged", resp(200, {}, merged), T);
  s = M.applySearch(s, t2, "opened", resp(200, {}, opened), T);
  s = M.applySearch(s, t2, "issues", { ok: false, error: "timeout" }, T);
  out.moved = M.applyCheck(s, t1, resp(200, { etag: "\"x\"" }, [{ repo: { name: "omacom/omarchy-next" } }]), T).state.targets[t1.key];
  out.sum7d = M.summarize(s.targets[t1.key], "7d", T - 3 * HOUR, T);
  out.sum24h = M.summarize(s.targets[t1.key], "24h", 0, T);
  out.badge = M.badge(s, [t1, t2], T - 3 * HOUR, T);
  out.expanded = M.expandedItems(out.sum7d, 2);
  out.ages = [M.ageParts(T - 5000, T), M.ageParts(T - 5 * 60000, T), M.ageParts(T - 30 * HOUR, T), M.ageParts(T - 72 * HOUR, T)];
  out.roundTrip = M.parseState(M.serializeState(M.markSeen(s, T)), T);
  out.cost = [M.requestCost({ type: "rate" }, resp(200, {}, null), true),
    M.requestCost(plan.jobs[0], resp(304, {}, null), true), M.requestCost(plan.jobs[0], resp(304, {}, null), false)];
  out.exhausted = M.exhaustedPause(resp(200, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1797500100" }, null), T);
  const started = M.startRun(M.emptyState(), [t1, t2], false, T, null);
  const step = M.nextJob(started.run, [t1.key], true, T);
  const rated = M.applyResponse(started.state, step.run, step.job, resp(200, {}, { resources: {
    core: { limit: 5000, remaining: 4990, used: 10, reset: 1797503600 },
    search: { limit: 30, remaining: 2, used: 28, reset: 1797500060 } } }), [t1, t2], true, T);
  out.runStart = started.run.jobs;
  out.runStep = [step.job, M.nextJob(rated.run, [t1.key], true, T + 200), M.nextJob(rated.run, [t1.key], false, T + 1000)];
  out.runBudget = rated.run.budget;
  out.runAuth = M.applyResponse(rated.state, rated.run, step.job, resp(401, {}, null), [t1, t2], true, T);
  out.runFinish = M.finishRun(rated.state, rated.run, T);
  out.tokens = [M.validToken("ghp_" + "a".repeat(36)), M.validToken("bad token"), M.searchGapMs(false)];
  return JSON.stringify(out);
}
