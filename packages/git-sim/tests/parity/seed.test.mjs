import { parity, edit, rm, sub } from "../helpers/parity.mjs";

parity("the seed is the same repository on both sides", []);

// The last edit is refused by the simulator, so the real side must not get it.
parity("edits land in the working folder on both sides", [
  sub("README.md", "teh", "the"), edit("notes/todo.txt", "one\ntwo\n"), edit("notes/deep/x.txt", "x\n"), rm("docs/setup.md"), edit("empty.txt", ""),
  edit("src/extra.js", "extra\n"), rm("notes/deep/x.txt"), edit("café.txt", "x\n"),
]);
