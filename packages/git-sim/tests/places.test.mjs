import { test } from "node:test";
import assert from "node:assert/strict";
import { slugOf, urlOf } from "./helpers/sim.mjs";

test("slugOf reads GitHub addresses and nothing else", () => {
  for (const a of ["https://github.com/you/lumen.git", "https://github.com/you/lumen", "https://github.com/you/lumen/", "git@github.com:you/lumen.git"]) {
    assert.equal(slugOf(a), "you/lumen", a);
  }
  for (const a of ["https://gitlab.com/you/lumen", "https://github.com/you", "https://github.com/you/lumen/x", "lumen", ""]) assert.equal(slugOf(a), null, a);
  assert.equal(urlOf("lumen-dev/lumen"), "https://github.com/lumen-dev/lumen.git");
});
