import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { buildSync } from "esbuild";

test("the engine stays small once minified and gzipped", () => {
  const out = buildSync({ entryPoints: [new URL("../src/index.ts", import.meta.url).pathname], bundle: true, minify: true, format: "esm", target: "es2022", write: false });
  const kb = gzipSync(out.outputFiles[0].contents).length / 1024;
  console.log(`engine: ${kb.toFixed(1)} KB gzip`);
  assert.ok(kb < 33, `the engine is ${kb.toFixed(1)} KB gzip`); // 28.8 KB at the end of milestone 1, plus 15 percent
});
