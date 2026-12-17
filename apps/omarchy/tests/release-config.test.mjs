import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../../../.changeset/config.json", import.meta.url), "utf8"));

// The plugin ships the core inside it, so a core change must always release the plugin too.
test("a core change always bumps the plugin version", () => {
  const groups = config.fixed || [];
  assert.ok(groups.some((g) => g.includes("@gh-watch/core") && g.includes("@gh-watch/omarchy")));
});

const workflow = (name) => readFileSync(new URL(`../../../.github/workflows/${name}`, import.meta.url), "utf8");

// Splits a workflow into its jobs by the two-space job keys under "jobs:".
function jobs(text) {
  const body = text.slice(text.indexOf("\njobs:\n") + 7);
  return body.split(/^(?=  [\w-]+:$)/m).filter((j) => j.trim());
}

test("the job holding the deploy key never installs packages", () => {
  const withKey = jobs(workflow("release-omarchy.yml")).filter((j) => j.includes("OMARCHY_RELEASE_DEPLOY_KEY"));
  assert.equal(withKey.length, 1);
  assert.doesNotMatch(withKey[0], /pnpm|npm install|action-setup/);
});

test("every action is pinned to a full commit SHA", () => {
  for (const name of ["ci.yml", "release-omarchy.yml"]) {
    for (const line of workflow(name).match(/uses: \S+/g)) {
      assert.match(line, /@[0-9a-f]{40}$/, name + ": " + line);
    }
  }
});

// CI has no Quickshell, so this is the only check of the core inside the real QML engine.
test("release steps run the QML smoke test before tagging", () => {
  const readme = readFileSync(new URL("../../../README.md", import.meta.url), "utf8");
  const steps = readme.slice(readme.indexOf("## Release the Omarchy plugin"));
  const smoke = steps.indexOf("smoke:qml");
  assert.ok(smoke > 0 && smoke < steps.indexOf("git-tag"));
});
