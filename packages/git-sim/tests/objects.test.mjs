import { test } from "node:test";
import assert from "node:assert/strict";
import { sha1, putBlob, putTree, putCommit, flatten, filesAt, commitAt, byteOrder } from "./helpers/sim.mjs";

const bytes = (s) => new TextEncoder().encode(s);
const MIRA = { name: "Mira Chen", email: "mira@lumen.example" };

test("sha1 matches the published test values", () => {
  assert.equal(sha1(bytes("")), "da39a3ee5e6b4b0d3255bfef95601890afd80709");
  assert.equal(sha1(bytes("abc")), "a9993e364706816aba3e25717850c26c9cd0d89d");
  assert.equal(sha1(bytes("a".repeat(1_000_000))), "34aa973cd4c4daa4f61eeb2bdbad27316534016f");
});

test("a blob gets the id real git gives it", () => {
  const s = {};
  assert.equal(putBlob(s, ""), "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
  assert.equal(putBlob(s, "hello\n"), "ce013625030ba8dba906f756967f9e9ca394464a");
  assert.equal(putBlob(s, "café ☕\n"), "df113425d6f29a3f8cfb2ca897bebf8703e56d20");
  assert.deepEqual(s["ce013625030ba8dba906f756967f9e9ca394464a"], { type: "blob", text: "hello\n" });
});

test("a tree sorts a folder as if its name ended with a slash", () => {
  const s = {};
  assert.equal(putTree(s, {}), "4b825dc642cb6eb9a060e54bf8d69288fbee4904");
  const id = putTree(s, { "a/x": putBlob(s, "x\n"), "a.txt": putBlob(s, "dot\n"), "a-b": putBlob(s, "dash\n") });
  assert.equal(id, "795d4f16ff4a8a774664ccdad9aa69e369ccff51");
  assert.deepEqual(s[id].entries.map((e) => e.name), ["a-b", "a.txt", "a"]);
  assert.deepEqual(Object.keys(flatten(s, id)).sort(), ["a-b", "a.txt", "a/x"]);
});

test("a commit with folders gets the id real git gives it", () => {
  const s = {};
  const f1 = { "README.md": "# Lumne\n\nIt is teh fast web server\n", "src/server.js": "export const port = 8080;\n", "docs/setup.md": "Run it.\n" };
  const tree = (files) => putTree(s, Object.fromEntries(Object.entries(files).map(([p, t]) => [p, putBlob(s, t)])));
  const who = (time) => ({ ...MIRA, time });
  const c1 = putCommit(s, { tree: tree(f1), parents: [], author: who(1797552000), committer: who(1797552000), message: "Start the project\n" });
  const c2 = putCommit(s, { tree: tree({ ...f1, "src/router.js": "export const routes = [];\n" }), parents: [c1], author: who(1797552060), committer: who(1797552060), message: "Add the router\n" });
  assert.equal(c1, "3f437ffe7fc586d9665ba704bf3e3d3d14ecbb88");
  assert.equal(c2, "d8076188f7635f0da326edc4577fa088641c6ab1");
  assert.equal(commitAt(s, c2).parents[0], c1);
  assert.equal(Object.keys(filesAt(s, c2)).length, 4);
});

test("asking for a commit that is not one throws", () => {
  const s = {};
  assert.throws(() => commitAt(s, putBlob(s, "x\n")));
  assert.throws(() => commitAt(s, "0".repeat(40)));
});

test("byteOrder sorts like git: by the UTF-8 bytes", () => {
  const pool = ["a", "b", "Z", "/", ".", "-", "é", "ж", "中", "\u{1F600}", "\u{10000}", "\uE000", "\uFFFD", "\uD7FF"];
  let n = 1;
  const pick = () => pool[(n = (n * 1103515245 + 12345) % 2147483648) % pool.length];
  const sign = (x) => Math.sign(x);
  const bytesOrder = (a, b) => { const x = bytes(a), y = bytes(b); for (let i = 0; i < x.length && i < y.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return x.length - y.length; };
  for (let i = 0; i < 5000; i++) {
    const a = Array.from({ length: 1 + (i % 4) }, pick).join(""), b = i % 7 ? Array.from({ length: 1 + (i % 3) }, pick).join("") : a + pick();
    assert.equal(sign(byteOrder(a, b)), sign(bytesOrder(a, b)), JSON.stringify([a, b]));
  }
});
