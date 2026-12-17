import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const srcDir = join(root, "src");
const sources = readdirSync(srcDir).map((name) => ({ name, text: readFileSync(join(srcDir, name), "utf8") }));

test("type check rejects library methods newer than ES2017", () => {
  const dir = mkdtempSync(join(tmpdir(), "core-guard-"));
  try {
    const config = { extends: join(root, "tsconfig.json"), include: [join(root, "tests/fixtures/uses-flatmap.ts")] };
    writeFileSync(join(dir, "tsconfig.json"), JSON.stringify(config));
    let output = "";
    assert.throws(() => {
      try {
        execFileSync(join(root, "node_modules/.bin/tsc"), ["-p", dir], { encoding: "utf8" });
      } catch (e) {
        output = String(e.stdout) + String(e.stderr);
        throw e;
      }
    });
    assert.match(output, /TS2550[^\n]*flatMap/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("source has no async, timers, network or Node APIs", () => {
  const banned = /\basync\b|\bawait\b|\bfetch\s*\(|setTimeout|setInterval|\brequire\s*\(|from ["']node:|\bprocess\./;
  for (const f of sources) assert.doesNotMatch(f.text, banned, f.name);
});

test("source has no top-level let or var", () => {
  for (const f of sources) assert.doesNotMatch(f.text, /^(export\s+)?(let|var)\s/m, f.name);
});

test("src holds TypeScript only", () => {
  for (const f of sources) assert.match(f.name, /\.ts$/);
});

test("exports hold no shared mutable state", async () => {
  const core = await import(new URL("../dist/core.mjs", import.meta.url).href);
  for (const [name, value] of Object.entries(core)) {
    if (typeof value === "function" || value === null || typeof value !== "object") continue;
    if (value instanceof RegExp) {
      assert.doesNotMatch(value.flags, /[gy]/, name + " keeps lastIndex between calls");
      continue;
    }
    assert.ok(Object.isFrozen(value), name + " can be changed by any QML component");
  }
});
