import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const root = (p) => new URL("../../../" + p, import.meta.url);
const config = JSON.parse(readFileSync(root(".changeset/config.json"), "utf8"));

// Each workspace package and the workspace packages it depends on.
function workspaceDeps() {
  const out = {};
  for (const dir of ["packages", "apps"]) {
    for (const name of readdirSync(root(dir))) {
      if (!existsSync(root(dir + "/" + name + "/package.json"))) continue;
      const pkg = JSON.parse(readFileSync(root(dir + "/" + name + "/package.json"), "utf8"));
      const all = Object.assign({}, pkg.dependencies, pkg.devDependencies);
      out[pkg.name] = Object.keys(all).filter((d) => String(all[d]).startsWith("workspace:"));
    }
  }
  return out;
}

// The package names in a changeset's front matter.
function bumped(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!m) return [];
  return m[1].split(/\r?\n/).map((l) => /^\s*["']?([^"':]+?)["']?\s*:/.exec(l)).filter(Boolean).map((x) => x[1]);
}

// Apps ship a copy of what they depend on, so every dependent of a bumped package needs a bump too.
function missingDependents(names, deps, ignored = []) {
  return Object.keys(deps).filter((pkg) =>
    !ignored.includes(pkg) && !names.includes(pkg) && deps[pkg].some((d) => names.includes(d)));
}

test("the changeset rule catches a bump that skips a dependent", () => {
  const deps = { "@gh-watch/core": [], "@gh-watch/github": ["@gh-watch/core"], "@gh-watch/omarchy": ["@gh-watch/core"],
    "gh-watch": ["@gh-watch/core", "@gh-watch/github"] };
  assert.deepEqual(missingDependents(["@gh-watch/core"], deps).sort(), ["@gh-watch/github", "@gh-watch/omarchy", "gh-watch"]);
  assert.deepEqual(missingDependents(["@gh-watch/omarchy"], deps), []);
  assert.deepEqual(bumped('---\n"@gh-watch/core": patch\ngh-watch: minor\n---\n\nFix.\n'), ["@gh-watch/core", "gh-watch"]);
});

// The website deploys from main on its own, so it has no versions or tags.
test("the website is never versioned", () => {
  assert.ok((config.ignore || []).includes("@gh-watch/docs"));
});

// The simulator ships inside the website, so it has no versions or tags either.
test("the simulator is never versioned", () => {
  assert.ok((config.ignore || []).includes("@gh-watch/git-sim"));
});

test("ignored packages never need a bump", () => {
  const deps = { "@gh-watch/core": [], "@gh-watch/docs": ["@gh-watch/core"] };
  assert.deepEqual(missingDependents(["@gh-watch/core"], deps, ["@gh-watch/docs"]), []);
});

test("every changeset bumps the packages that depend on what it bumps", () => {
  const deps = workspaceDeps();
  assert.ok(deps["gh-watch"].includes("@gh-watch/core"));
  for (const file of readdirSync(root(".changeset")).filter((f) => f.endsWith(".md") && f !== "README.md")) {
    const names = bumped(readFileSync(root(".changeset/" + file), "utf8"));
    assert.deepEqual(missingDependents(names, deps, config.ignore || []), [], file + " must also bump these");
  }
});

// Locked versions would release the plugin, and ask the marketplace to re-check it, for every CLI change.
test("package versions are not locked together", () => {
  assert.deepEqual(config.fixed || [], []);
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
  for (const name of readdirSync(root(".github/workflows"))) {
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
  assert.ok(smoke > 0 && smoke < steps.indexOf("git tag -a"));
});

// changeset git-tag tags every package, and a pushed plugin tag starts a release that cannot be undone.
test("release steps tag only the package being released", () => {
  const readme = readFileSync(root("README.md"), "utf8");
  assert.doesNotMatch(readme, /changeset git-tag|changeset tag|push --tags|--follow-tags/);
  assert.match(readme, /git tag -a @gh-watch\/omarchy@<version> -m @gh-watch\/omarchy@<version>/);
  assert.match(readme, /git tag -a gh-watch@<version> -m gh-watch@<version>/);
});

test("a release never waits for the website or its font download", () => {
  for (const name of ["release-omarchy.yml", "release-cli.yml"]) {
    const runs = [...workflow(name).matchAll(/run: (pnpm .*test.*)/g)].map((m) => m[1]);
    assert.deepEqual(runs, ["pnpm turbo run test --filter=!@gh-watch/docs --filter=!@gh-watch/git-sim"], name);
  }
});
