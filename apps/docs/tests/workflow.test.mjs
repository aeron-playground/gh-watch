import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = () => readFileSync(new URL("../../../.github/workflows/docs.yml", import.meta.url), "utf8");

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
