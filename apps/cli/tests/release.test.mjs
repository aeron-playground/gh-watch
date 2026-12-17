import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../../../.github/workflows/release-cli.yml", import.meta.url), "utf8");

// Splits a workflow into its jobs by the two-space job keys under "jobs:".
function jobs(text) {
  const body = text.slice(text.indexOf("\njobs:\n") + 7);
  return body.split(/^(?=  [\w-]+:$)/m).filter((j) => j.trim());
}

test("only one job can write releases, and it installs nothing", () => {
  const top = workflow.slice(0, workflow.indexOf("\njobs:\n"));
  assert.match(top, /permissions:\n  contents: read/);
  const writers = jobs(workflow).filter((j) => j.includes("contents: write"));
  assert.equal(writers.length, 1);
  assert.doesNotMatch(writers[0], /pnpm|npm |action-setup|setup-bun|setup-node|actions\/checkout/);
});

test("release binaries use the names gh extension install looks for", () => {
  const compile = readFileSync(new URL("../scripts/compile.sh", import.meta.url), "utf8");
  assert.match(compile, /linux-amd64 linux-arm64 darwin-amd64 darwin-arm64 windows-amd64/);
  assert.match(workflow, /tags:\n\s+- "gh-watch@\*"/);
  assert.match(workflow, /SHA256SUMS/);
});

// A compiled binary must not read .env or bunfig.toml from whatever folder it runs in.
test("binaries ignore .env and bunfig.toml in the current folder", () => {
  const compile = readFileSync(new URL("../scripts/compile.sh", import.meta.url), "utf8");
  assert.match(compile, /--no-compile-autoload-dotenv/);
  assert.match(compile, /--no-compile-autoload-bunfig/);
});
