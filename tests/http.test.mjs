import { test } from "node:test";
import assert from "node:assert/strict";
import { loadModel } from "./load-model.mjs";

const M = loadModel();
const T = 1797500000000;
const plain = (x) => JSON.parse(JSON.stringify(x));

// Same line endings gh prints: bare LF after the status line, CRLF after headers.
const raw304 = "HTTP/2.0 304 Not Modified\nAccess-Control-Allow-Origin: *\r\nX-Ratelimit-Remaining: 4994\r\n\n";
const raw200 = "HTTP/2.0 200 OK\nEtag: W/\"0d42\"\r\nX-Poll-Interval: 60\r\nContent-Type: application/json\r\n\n" +
  JSON.stringify([{ id: "1", type: "PushEvent" }]);

const searchBody = {
  total_count: 3,
  items: [
    {
      number: 1841, title: "Fix <img src=\"https://example.invalid/t\">\nsecond line", user: { login: "kaanx" },
      repository_url: "https://api.github.com/repos/basecamp/omarchy",
      created_at: "2026-12-17T10:00:00Z", updated_at: "2026-12-17T11:00:00Z",
      pull_request: { merged_at: "2026-12-17T11:00:00Z" },
    },
    {
      number: 7, title: "evil", user: { login: "x" },
      repository_url: "https://evil.example/repos/a/b",
      created_at: "2026-12-17T10:00:00Z", updated_at: "2026-12-17T10:00:00Z",
    },
    {
      number: 1838, title: "Bluetooth menu empty", user: { login: "lena" },
      repository_url: "https://api.github.com/repos/basecamp/omarchy",
      created_at: "2026-12-16T10:00:00Z", updated_at: "2026-12-16T12:00:00Z",
    },
  ],
};

test("304 from gh parses with no body", () => {
  const r = M.parseHttpResponse(raw304, 2e6);
  assert.equal(r.ok, true);
  assert.equal(r.status, 304);
  assert.equal(r.body, null);
  assert.equal(r.headers["x-ratelimit-remaining"], "4994");
});

test("200 parses headers lowercased and JSON body", () => {
  const r = M.parseHttpResponse(raw200, 2e6);
  assert.equal(r.status, 200);
  assert.equal(r.headers["etag"], "W/\"0d42\"");
  assert.equal(r.body[0].type, "PushEvent");
  assert.equal(M.pollIntervalMs(r.headers, 0), 60000);
});

test("curl style status line and a 100-continue block are handled", () => {
  const raw = "HTTP/1.1 100 Continue\r\n\r\nHTTP/2 200\r\nEtag: \"a\"\r\n\r\n{\"total_count\":0}";
  const r = M.parseHttpResponse(raw, 2e6);
  assert.equal(r.status, 200);
  assert.equal(r.body.total_count, 0);
});

test("curl -L output skips the redirect block", () => {
  const raw = "HTTP/2 301\r\nLocation: https://api.github.com/repositories/1/events\r\n\r\nHTTP/2 200\r\nEtag: \"b\"\r\n\r\n[]";
  const r = M.parseHttpResponse(raw, 2e6);
  assert.equal(r.status, 200);
  assert.equal(r.headers["etag"], '"b"');
  assert.equal(r.body.length, 0);
});

test("poll interval falls back when the header is missing", () => {
  const h = M.parseHttpResponse(raw304, 2e6).headers;
  assert.equal(M.pollIntervalMs(h, 90000), 90000);
  assert.equal(M.pollIntervalMs(h, 0), 60000);
  assert.equal(M.pollIntervalMs({ "x-poll-interval": "abc" }, 0), 60000);
});

test("empty and oversized responses are errors", () => {
  assert.equal(M.parseHttpResponse("", 2e6).error, "no-response");
  assert.equal(M.parseHttpResponse("x".repeat(2e6 + 1), 2e6).error, "too-large");
  assert.equal(M.parseHttpResponse("garbage", 2e6).error, "bad-format");
});

test("retry-after decides the pause", () => {
  assert.equal(M.nextPause(403, { "retry-after": "120" }, "", 0, T).pausedUntilMs, T + 120000);
});

test("remaining zero waits until reset", () => {
  const p = M.nextPause(403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1797520000" }, "", 0, T);
  assert.equal(p.pausedUntilMs, 1797520000000);
});

test("no hints backs off 60s and doubles to a 30 min cap", () => {
  assert.deepEqual(plain(M.nextPause(429, {}, "", 0, T)), { pausedUntilMs: T + 60000, backoffMs: 60000 });
  assert.equal(M.nextPause(429, {}, "", 60000, T).backoffMs, 120000);
  assert.equal(M.nextPause(429, {}, "", 1200000, T).backoffMs, 1800000);
});

test("secondary rate limit message is a rate limit", () => {
  assert.notEqual(M.nextPause(403, {}, '{"message":"You have exceeded a secondary rate limit"}', 0, T), null);
});

test("403 without rate limit signs is not a pause", () => {
  assert.equal(M.nextPause(403, {}, '{"message":"Resource not accessible by integration"}', 0, T), null);
  assert.equal(M.nextPause(451, {}, "", 0, T), null);
  assert.equal(M.nextPause(200, {}, "", 0, T), null);
});

test("rate_limit body parses core and search", () => {
  const r = M.parseRateLimit({ resources: {
    core: { limit: 5000, remaining: 4988, used: 12, reset: 1797518026 },
    search: { limit: 30, remaining: 30, used: 0, reset: 1797517344 },
  } });
  assert.deepEqual(plain(r.core), { limit: 5000, remaining: 4988, used: 12, resetMs: 1797518026000 });
  assert.equal(r.search.limit, 30);
  assert.equal(M.parseRateLimit({}), null);
});

test("items keep markup as text, lose newlines, and drop foreign hosts", () => {
  const items = M.normalizeItems(searchBody, 100);
  assert.equal(items.length, 2);
  const pr = items[0];
  assert.equal(pr.title, "Fix <img src=\"https://example.invalid/t\"> second line");
  assert.equal(pr.url, "https://github.com/basecamp/omarchy/pull/1841");
  assert.equal(pr.isPr, true);
  assert.equal(pr.mergedMs, Date.parse("2026-12-17T11:00:00Z"));
  assert.equal(items[1].url, "https://github.com/basecamp/omarchy/issues/1838");
  assert.equal(items[1].mergedMs, null);
  assert.equal(M.normalizeItems(searchBody, 1).length, 1);
  assert.equal(M.normalizeItems(null, 100).length, 0);
});

test("sanitizeText caps length", () => {
  assert.equal(M.sanitizeText("a".repeat(300), 200).length, 200);
  assert.equal(M.sanitizeText(null, 10), "");
});

test("validEtag accepts real tags and refuses header injection", () => {
  assert.equal(M.validEtag('W/"abc"'), true);
  assert.equal(M.validEtag('"abc"'), true);
  assert.equal(M.validEtag('"a"\r\nX: y'), false);
  assert.equal(M.validEtag(""), false);
});
