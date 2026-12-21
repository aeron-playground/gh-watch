import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { changes } from "./sim.mjs";

const PROBE = [
  "git symbolic-ref -q HEAD || git rev-parse HEAD", "echo @@@",
  "git for-each-ref --format='%(refname) %(objectname)'", "echo @@@",
  "git ls-files -s", "echo @@@",
  "git status --porcelain", "echo @@@",
  "git stash list --format=%H", "echo @@@",
  "if [ -d .git/rebase-merge ] || [ -d .git/rebase-apply ]; then echo rebase",
  "elif [ -f .git/MERGE_HEAD ]; then echo merge",
  "elif [ -f .git/CHERRY_PICK_HEAD ]; then echo cherry-pick",
  "elif [ -f .git/REVERT_HEAD ]; then echo revert",
  "elif [ -f .git/sequencer/todo ]; then if head -1 .git/sequencer/todo | grep -q '^revert'; then echo revert; else echo cherry-pick; fi",
  "fi",
].join("\n");

function walk(dir, under = "") {
  const out = {};
  for (const e of readdirSync(join(dir, under), { withFileTypes: true })) {
    const path = under ? `${under}/${e.name}` : e.name;
    if (path === ".git") continue;
    if (e.isDirectory()) Object.assign(out, walk(dir, path));
    else out[path] = readFileSync(join(dir, path), "utf8");
  }
  return out;
}

const list = (block) => block.split("\n").filter((l) => l !== "");

// The state of the real repository, in the same shape as simState.
export function realState(real) {
  const r = real.run(PROBE, 0);
  const [head, refs, index, status, stash, op] = r.out.split("@@@\n");
  return {
    head: head.trim(),
    refs: list(refs).filter((l) => !l.startsWith("refs/stash ")),
    index: list(index),
    files: walk(real.dir),
    status: list(status),
    op: (op ?? "").trim(),
    stash: list(stash),
  };
}

const bytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));

export function simState(world) {
  const repo = world.repos[world.me];
  const work = repo.work;
  const index = [];
  for (const path of Object.keys(work.index).sort(bytes)) {
    const e = work.index[path];
    if (e.id) { index.push(`100644 ${e.id} 0\t${path}`); continue; }
    if (e.base) index.push(`100644 ${e.base} 1\t${path}`);
    if (e.ours) index.push(`100644 ${e.ours} 2\t${path}`);
    if (e.theirs) index.push(`100644 ${e.theirs} 3\t${path}`);
  }
  return {
    head: repo.head,
    refs: Object.keys(repo.refs).sort(bytes).map((name) => `${name} ${repo.refs[name]}`),
    index,
    files: { ...work.files },
    status: changes(world).map((c) => `${c.x}${c.y} ${c.path}`),
    op: work.op ? work.op.kind : "",
    stash: [...work.stash],
  };
}

const show = (v) => (typeof v === "string" ? JSON.stringify(v) : JSON.stringify(v, null, 1));

// Throws on the first field that differs, and says where.
export function compare(sim, real, where) {
  for (const field of ["head", "refs", "index", "files", "status", "op", "stash"]) {
    try { assert.deepStrictEqual(sim[field], real[field]); }
    catch { throw new Error(`${where}: ${field} differs\n--- simulator\n${show(sim[field])}\n--- real git\n${show(real[field])}`); }
  }
}
