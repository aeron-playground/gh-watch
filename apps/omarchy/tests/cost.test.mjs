import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("the widget counts its requests with the login in mind", () => {
  const qml = readFileSync(new URL("../Service.qml", import.meta.url), "utf8");
  assert.deepEqual(qml.match(/Model\.requestCost\(.*\)/g), ['Model.requestCost(job, resp, authMode !== "none")']);
});
