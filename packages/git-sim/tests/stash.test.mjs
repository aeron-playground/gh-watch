import { test } from "node:test";
import assert from "node:assert/strict";
import { act, exec } from "./helpers/sim.mjs";
import { fresh } from "./helpers/seed.mjs";

test("a stash says that files went away and came back", () => {
  const w = fresh(); act(w, { type: "edit", path: "README.md", text: "x\n" });
  const save = exec(w, "git stash").events.find((e) => e.type === "stash"); assert.equal(save.dir, "save"); assert.equal(save.id, w.repos.laptop.work.stash[0]);
  assert.deepEqual(exec(w, "git stash pop").events.find((e) => e.type === "stash"), { type: "stash", repo: "laptop", dir: "back", id: save.id });
});
test("stash forms the simulator does not have say so", () => {
  for (const line of ["git stash -u", "git stash show", "git stash clear", "git stash branch x"]) assert.match(exec(fresh(), line).err, /^sim\./, line);
});
