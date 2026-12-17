import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadModel } from "./load-model.mjs";

const M = loadModel();
const text = readFileSync(new URL("./fixtures/state-0.1.0.json", import.meta.url), "utf8");

test("state saved by 0.1.0 loads unchanged", () => {
  const loaded = M.parseState(text, 1797500003000);
  assert.deepEqual(JSON.parse(M.serializeState(loaded)), JSON.parse(text));
});
