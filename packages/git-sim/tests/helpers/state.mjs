import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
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
  "fi", "echo @@@",
  "git cat-file --batch-all-objects --batch-check='%(objectname) %(objecttype)' | sed -n 's/ commit$//p'", "echo @@@",
  "git rev-list --all --reflog", "echo @@@",
  "find . -path ./.git -prune -o -type d -empty -print | sed 's|^\\./||' | LC_ALL=C sort", "echo @@@",
  "git config --get-regexp '^(remote|branch)\\.'",
].join("\n");
// A hosted repo: its labels and every commit it holds.
const BARE = ["git for-each-ref --format='%(refname) %(objectname)'", "echo @@@",
  "git cat-file --batch-all-objects --batch-check='%(objectname) %(objecttype)' | sed -n 's/ commit$//p'", "echo @@@", "git rev-list --all"].join("\n");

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
const NONE = { head: "", refs: [], index: [], files: {}, dirs: [], status: [], op: "", stash: [], commits: { all: [], reach: [] }, config: [] };

// The state of the real side, in the same shape as simState.
export function realState(real) {
  const hosted = {};
  const gh = join(real.home, "gh");
  for (const owner of existsSync(gh) ? readdirSync(gh) : []) {
    for (const name of readdirSync(join(gh, owner))) {
      const [refs, commits, reach] = real.runIn(join(gh, owner, name), BARE).out.split("@@@\n");
      hosted[`${owner}/${name.replace(/\.git$/, "")}`] = { refs: list(refs), commits: { all: list(commits), reach: list(reach) } };
    }
  }
  const cwd = real.cwd().replace(real.home, "/home/you");
  if (!existsSync(join(real.dir, ".git"))) return { cwd, hosted, ...NONE };
  const r = real.runIn(real.dir, PROBE);
  const [head, refs, index, status, stash, op, commits, reach, dirs, config] = r.out.split("@@@\n");
  const github = (l) => l.replaceAll(`file://${real.home}/gh/`, "https://github.com/");
  return {
    cwd, hosted,
    head: head.trim(),
    refs: list(refs).filter((l) => !l.startsWith("refs/stash ")),
    index: list(index),
    files: walk(real.dir),
    dirs: list(dirs),
    status: list(status),
    op: (op ?? "").trim(),
    stash: list(stash),
    commits: { all: list(commits), reach: list(reach) },
    config: list(config ?? "").map(github).sort(),
  };
}

const bytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
// Labels as for-each-ref lists them: symbolic ones show the id they lead to.
const labels = (repo) => {
  const all = { ...repo.refs };
  for (const [name, to] of Object.entries(repo.sym ?? {})) if (Object.hasOwn(repo.refs, to)) all[name] = repo.refs[to];
  return Object.keys(all).sort(bytes).map((name) => `${name} ${all[name]}`);
};

// Git's settings for remotes and what branches follow, as git config --get-regexp lists them.
function configOf(repo) {
  const lines = [];
  for (const [name, url] of Object.entries(repo.remotes ?? {})) lines.push(`remote.${name}.url ${url}`, `remote.${name}.fetch +refs/heads/*:refs/remotes/${name}/*`);
  for (const [branch, t] of Object.entries(repo.track ?? {})) lines.push(`branch.${branch}.remote ${t.remote}`, `branch.${branch}.merge ${t.merge}`);
  return lines.sort();
}

export function simState(world) {
  const hosted = {};
  for (const name of Object.keys(world.repos)) {
    if (name !== world.me) hosted[name] = { refs: labels(world.repos[name]), commits: Object.keys(world.repos[name].commits).sort() };
  }
  const repo = world.repos[world.me];
  if (!repo) return { cwd: world.cwd, hosted, ...NONE, commits: [] };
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
    cwd: world.cwd, hosted,
    head: repo.head,
    refs: labels(repo),
    index,
    files: { ...work.files },
    dirs: [...work.dirs].sort(bytes),
    status: changes(world).map((c) => `${c.x}${c.y} ${c.path}`),
    op: work.op ? work.op.kind : "",
    stash: [...work.stash],
    commits: Object.keys(repo.commits).sort(),
    config: configOf(repo),
  };
}

// Git also keeps commits nothing reaches (a refused merge leaves some), and no command shows them.
// So every simulator commit must exist in git, and every commit git reaches must be in the simulator.
function commitsMatch(sim, real) {
  const all = new Set(real.all), mine = new Set(sim);
  const extra = sim.filter((id) => !all.has(id)), missing = [...new Set(real.reach)].filter((id) => !mine.has(id)).sort();
  return extra.length || missing.length ? { "only in the simulator": extra, "reached in git, missing in the simulator": missing } : null;
}

const show = (v) => (typeof v === "string" ? JSON.stringify(v) : JSON.stringify(v, null, 1));
const REMOTE_HEAD = /^refs\/remotes\/[^/]+\/HEAD /;

// Throws on the first field that differs, and says where.
export function compare(sim, real, where) {
  // Git before 2.48 makes <remote>/HEAD only on clone, not on fetch.
  const theirs = new Set(real.refs.filter((l) => REMOTE_HEAD.test(l)).map((l) => l.split(" ")[0]));
  sim = { ...sim, refs: sim.refs.filter((l) => !REMOTE_HEAD.test(l) || theirs.has(l.split(" ")[0])) };
  const differs = (field, a, b) => new Error(`${where}: ${field} differs\n--- simulator\n${show(a)}\n--- real git\n${show(b)}`);
  for (const field of ["cwd", "hosted", "head", "refs", "index", "files", "dirs", "status", "op", "stash", "commits", "config"]) {
    if (field === "commits") { const d = commitsMatch(sim.commits, real.commits); if (d) throw differs("commits", d, "(see the simulator side)"); continue; }
    if (field === "hosted") {
      const names = (o) => Object.keys(o).sort();
      if (names(sim.hosted).join() !== names(real.hosted).join()) throw differs("hosted", names(sim.hosted), names(real.hosted));
      for (const n of names(sim.hosted)) {
        try { assert.deepStrictEqual(sim.hosted[n].refs, real.hosted[n].refs); } catch { throw differs(`labels of ${n}`, sim.hosted[n].refs, real.hosted[n].refs); }
        const d = commitsMatch(sim.hosted[n].commits, real.hosted[n].commits);
        if (d) throw differs(`commits of ${n}`, d, "(see the simulator side)");
      }
      continue;
    }
    try { assert.deepStrictEqual(sim[field], real[field]); }
    catch { throw differs(field, sim[field], real[field]); }
  }
}
