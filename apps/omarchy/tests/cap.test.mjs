import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("every GitHub request goes through the cap, and its size is checked in bytes before it is read", () => {
  const qml = readFileSync(new URL("../Service.qml", import.meta.url), "utf8");
  const commands = [...qml.matchAll(/request\.command = (.*)/g)].map((m) => m[1]);
  assert.ok(commands.length > 0);
  for (const c of commands) assert.match(c, /^Model\.cappedCommand\(/);
  assert.match(qml, /requestOut\.data\.byteLength > maxBytes/);
});
