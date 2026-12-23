import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = (name = "docs") => readFileSync(new URL(`../../../.github/workflows/${name}.yml`, import.meta.url), "utf8");

function jobs(text) {
  const body = text.slice(text.indexOf("\njobs:\n") + 7);
  return body.split(/^(?=  [\w-]+:$)/m).filter((j) => j.trim());
}

test("it deploys only from main, or by hand", () => {
  const yml = workflow();
  assert.match(yml, /push:\n\s+branches: \[main\]/);
  assert.match(yml, /workflow_dispatch:/);
  assert.doesNotMatch(yml, /pull_request/);
  assert.match(jobs(yml)[1], /if: github\.ref == 'refs\/heads\/main'/);
});

test("it runs when anything the site is built from changes", () => {
  const paths = ["apps/docs/**", "packages/core/**", "packages/git-sim/**", "apps/omarchy/i18n/en.json",
    "apps/*/package.json", "apps/*/CHANGELOG.md", "pnpm-lock.yaml", "pnpm-workspace.yaml", ".github/workflows/docs.yml"];
  for (const p of paths) assert.ok(workflow().includes(`- "${p}"`), p);
});

test("the build job can only read, the deploy job can only publish pages", () => {
  const yml = workflow();
  const [build, deploy, ...more] = jobs(yml);
  assert.equal(more.length, 0);
  assert.match(yml, /^permissions:\n  contents: read\n/m);
  assert.doesNotMatch(build, /write/);
  assert.match(build, /persist-credentials: false/);
  assert.match(deploy, /pages: write/);
  assert.match(deploy, /id-token: write/);
  assert.doesNotMatch(deploy, /contents: write|pnpm|checkout/);
  assert.match(deploy, /needs: build/);
  assert.match(deploy, /name: github-pages/);
});

test("it tests the site before uploading it, and never cancels a running deploy", () => {
  const yml = workflow();
  assert.match(yml, /pnpm turbo run test --filter=@gh-watch\/docs\.\.\.[\s\S]*upload-pages-artifact[\s\S]*path: apps\/docs\/dist/);
  assert.match(yml, /cancel-in-progress: false/);
});

test("the lessons are tested in three browsers, on every pull request that can change them", () => {
  const yml = workflow("lessons");
  assert.match(yml, /browser: \[chromium, firefox, webkit\]/);
  assert.match(yml, /fail-fast: false/);
  const paths = ["apps/docs/**", "packages/git-sim/**", "pnpm-lock.yaml", ".github/workflows/lessons.yml"];
  const lists = [...yml.matchAll(/paths:\n((?:\s+- .+\n)+)/g)].map((m) => [...m[1].matchAll(/- "(.+)"/g)].map((x) => x[1]));
  assert.deepEqual(lists, [paths, paths]); // for pull requests, and for main
  assert.match(yml, /push:\n\s+branches: \[main\]/);
});

test("a new push stops the older lesson run of the same pull request, never one on main", () => {
  const yml = workflow("lessons");
  assert.match(yml, /^concurrency:\n  group: lessons-\$\{\{ github\.event_name == 'pull_request' && github\.ref \|\| github\.run_id \}\}\n  cancel-in-progress: true$/m); // each run on main has a group of its own
});

test("the lessons workflow can only read, and pins every action like the others do", () => {
  const yml = workflow("lessons"), known = ["ci", "docs", "release-cli", "release-omarchy"].map(workflow).join("\n");
  assert.match(yml, /^permissions:\n  contents: read\n/m);
  assert.doesNotMatch(yml, /write|secrets\./);
  assert.match(yml, /persist-credentials: false/);
  const uses = [...yml.matchAll(/uses: (\S+) # v[\d.]+$/gm)].map((m) => m[1]);
  assert.equal(uses.length, yml.match(/uses:/g).length);
  for (const u of uses) {
    assert.match(u, /@[0-9a-f]{40}$/);
    assert.ok(known.includes(u), u);
  }
});
