import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { loadModel } from "./load-model.mjs";

const M = loadModel();
const run = (command, options = {}) => {
  const argv = Array.from(M.cappedCommand(command, 1000, 15));
  return spawnSync(argv[0], argv.slice(1), { maxBuffer: 100e6, ...options });
};

test("an answer that never ends is cut one byte over the cap, and its sender is stopped", () => {
  const started = Date.now();
  assert.equal(run(["yes"]).stdout.length, 1001);
  assert.ok(Date.now() - started < 5000, "the sender kept running until the timeout");
});

test("the cap counts bytes, not characters", () => {
  assert.equal(run(["printf", "%s", "\u20ac".repeat(900)]).stdout.length, 1001);
});

test("a normal answer, stdin and odd arguments pass through unchanged", () => {
  assert.equal(run(["printf", "%s", "a b;$(echo no)'\"*"]).stdout.toString(), "a b;$(echo no)'\"*");
  assert.equal(run(["cat"], { input: "from stdin" }).stdout.toString(), "from stdin");
});

test("a sender that says nothing is stopped by the timeout", () => {
  const argv = Array.from(M.cappedCommand(["sleep", "30"], 1000, 1));
  const started = Date.now();
  spawnSync(argv[0], argv.slice(1));
  assert.ok(Date.now() - started < 5000);
});
