import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadChangelogs } from "../src/lib/changelog.ts";
import { element, read, visibleText } from "./dist.mjs";

const fixture = (name) => fileURLToPath(new URL("./fixtures/" + name, import.meta.url));

test("without a changelog file, the section has the version and the releases link", () => {
  const [plugin, cli] = loadChangelogs(fixture("repo-none"));
  assert.deepEqual(plugin, { name: "Omarchy plugin", pkg: "@gh-watch/omarchy", version: "0.1.0",
    releasesUrl: "https://github.com/aeron-playground/omarchy-github-watch/releases", markdown: null });
  assert.equal(cli.name, "Command line tool");
  assert.equal(cli.releasesUrl, "https://github.com/aeron-playground/gh-watch/releases");
});

test("a changelog file is used without its top heading", () => {
  const [plugin, cli] = loadChangelogs(fixture("repo-with"));
  assert.ok(plugin.markdown.startsWith("## 0.2.0"));
  assert.ok(!plugin.markdown.includes("@gh-watch/omarchy"));
  assert.ok(plugin.markdown.includes("First release."));
  assert.equal(cli.markdown, null);
});

test("the built page shows both apps with their current version", () => {
  const main = visibleText(element(read("changelog/index.html"), "main"));
  for (const [name, dir] of [["Omarchy plugin", "omarchy"], ["Command line tool", "cli"]]) {
    const { version } = JSON.parse(readFileSync(new URL(`../../${dir}/package.json`, import.meta.url), "utf8"));
    assert.ok(main.includes(name), name);
    assert.ok(main.includes(version), `${name} ${version}`);
  }
});
