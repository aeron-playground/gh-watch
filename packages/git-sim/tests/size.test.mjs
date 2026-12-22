import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { buildSync } from "esbuild";

const src = new URL("../src/", import.meta.url).pathname;
// The gzipped size of a bundle made from this entry code.
const kb = (contents) => {
  const out = buildSync({ stdin: { contents, resolveDir: src, loader: "ts" }, bundle: true, minify: true, format: "esm", target: "es2022", write: false });
  return gzipSync(out.outputFiles[0].contents).length / 1024;
};

// The design caps a lesson page's start code at 60 KB. The page loads start.ts first, then later.ts and help.ts.
test("the engine stays small once minified and gzipped", () => {
  const start = kb(`export * from "./start.ts";`), all = kb(`export * from "./start.ts"; import "./later.ts"; export * from "./help.ts";`);
  console.log(`engine: start ${start.toFixed(1)} KB, all ${all.toFixed(1)} KB gzip`);
  assert.ok(start < 30.5, `the first part is ${start.toFixed(1)} KB gzip`);
  assert.ok(all < 58, `the whole engine is ${all.toFixed(1)} KB gzip`);
});
