import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../../../.changeset/config.json", import.meta.url), "utf8"));

// The plugin ships the core inside it, so a core change must always release the plugin too.
test("a core change always bumps the plugin version", () => {
  const groups = config.fixed || [];
  assert.ok(groups.some((g) => g.includes("@gh-watch/core") && g.includes("@gh-watch/omarchy")));
});
