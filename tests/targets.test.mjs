import { test } from "node:test";
import assert from "node:assert/strict";
import { loadModel } from "./load-model.mjs";

const M = loadModel();
const SINCE = "2026-12-10T00:00:00Z";
const parsed = (text) => M.parseTarget(text).target;

test("repo target parses with lowercased key", () => {
  const r = M.parseTarget("basecamp/omarchy");
  assert.equal(r.ok, true);
  assert.equal(r.target.kind, "repo");
  assert.equal(r.target.key, "basecamp/omarchy");
});

test("person in repo keeps typed case but lowercases key", () => {
  const t = parsed("@DHH in basecamp/omarchy");
  assert.equal(t.kind, "user-in-repo");
  assert.equal(t.user, "DHH");
  assert.equal(t.key, "@dhh in basecamp/omarchy");
});

test("person everywhere parses as user", () => {
  assert.equal(parsed("@torvalds").kind, "user");
});

test("bad targets are rejected with a reason", () => {
  const cases = [
    ["", "empty"],
    ["a/b/c", "format"],
    ["@-bad", "user"],
    ["@a--b", "user"],
    ["@" + "a".repeat(40), "user"],
    ["o/..", "repo"],
    ["o/" + "r".repeat(101), "repo"],
    ["o/r; rm -rf ~", "repo"],
  ];
  for (const [text, error] of cases) {
    const r = M.parseTarget(text);
    assert.equal(r.ok, false, text);
    assert.equal(r.error, error, text);
  }
});

test("adding the same target in other case is a duplicate", () => {
  const r = M.addTarget(["basecamp/omarchy"], "Basecamp/Omarchy");
  assert.equal(r.ok, false);
  assert.equal(r.error, "duplicate");
});

test("a 21st target hits the limit", () => {
  const list = Array.from({ length: 20 }, (_, i) => "o/r" + i);
  const r = M.addTarget(list, "o/new");
  assert.equal(r.ok, false);
  assert.equal(r.error, "limit");
});

test("addTarget returns a new list with the canonical text", () => {
  const before = ["a/b"];
  const r = M.addTarget(before, "  @DHH   in  basecamp/omarchy ");
  assert.equal(r.ok, true);
  assert.deepEqual([...r.list], ["a/b", "@DHH in basecamp/omarchy"]);
  assert.deepEqual(before, ["a/b"]);
});

test("removeTarget drops by key", () => {
  assert.deepEqual([...M.removeTarget(["a/b", "@X"], "@x")], ["a/b"]);
});

test("search query for a person in a repo", () => {
  assert.equal(
    M.searchQuery(parsed("@DHH in basecamp/omarchy"), "merged", SINCE),
    "repo:basecamp/omarchy author:DHH is:public is:pr is:merged merged:>=2026-12-10T00:00:00Z"
  );
});

test("search queries for opened and issues", () => {
  const repo = parsed("basecamp/omarchy");
  assert.equal(M.searchQuery(repo, "opened", SINCE), "repo:basecamp/omarchy is:public is:pr created:>=" + SINCE);
  assert.equal(M.searchQuery(parsed("@x"), "issues", SINCE), "author:x is:public is:issue created:>=" + SINCE);
});

test("search path sorts merged by updated and others by created", () => {
  const repo = parsed("basecamp/omarchy");
  const merged = M.searchPath(repo, "merged", SINCE);
  const opened = M.searchPath(repo, "opened", SINCE);
  assert.match(merged, /^\/search\/issues\?q=/);
  assert.match(merged, /&sort=updated&/);
  assert.match(opened, /&sort=created&/);
  assert.match(merged, /per_page=100/);
  assert.match(opened, /per_page=100/);
  assert.ok(!merged.includes(" "), "query must be URL-encoded");
});

test("check path uses the repo feed for a person in a repo", () => {
  assert.equal(M.checkPath(parsed("@dhh in basecamp/omarchy")), "/repos/basecamp/omarchy/events?per_page=1");
  assert.equal(M.checkPath(parsed("@torvalds")), "/users/torvalds/events/public?per_page=1");
});

test("links point at github.com", () => {
  assert.equal(M.targetUrl(parsed("@torvalds")), "https://github.com/torvalds");
  assert.equal(M.targetUrl(parsed("basecamp/omarchy")), "https://github.com/basecamp/omarchy");
  assert.equal(M.targetUrl(parsed("@dhh in basecamp/omarchy")), "https://github.com/basecamp/omarchy/pulls?q=author%3Adhh");
  assert.match(M.searchHtmlUrl(parsed("basecamp/omarchy"), "opened", SINCE), /^https:\/\/github\.com\/search\?q=.*&type=issues$/);
});
