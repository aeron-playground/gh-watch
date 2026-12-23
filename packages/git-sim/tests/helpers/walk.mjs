import { blobText, filesAt, headId, isAncestor, pickSide } from "./sim.mjs";
import { YOU, MIRA, JONAS, PEOPLE } from "./seed.mjs";
import { step } from "./parity.mjs";
import { openReal } from "./real.mjs";
import { compare, realState, simState } from "./state.mjs";
import * as sim from "./sim.mjs";

// Random numbers from a seed (mulberry32), so a walk can be run again step by step.
export function rng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (n) => Math.floor(next() * n), pick: (xs) => xs[Math.floor(next() * xs.length)] };
}

const WORDS = ["apple", "brook", "cedar", "delta", "ember", "fjord", "grove", "harbor", "iris", "juniper", "kettle", "lantern"];
const twelve = (tag) => WORDS.map((w, i) => `${tag} ${w} ${i + 1}`).join("\n") + "\n";

// The walk's own project: three files of 12 unique lines, made in three commits.
export const WALK_SEED = { user: YOU, start: "cloned", people: PEOPLE, maintainer: "mira", seed: [ // your fork, cloned, upstream fetched
  { by: MIRA, message: "Start the notes", files: { "notes.txt": twelve("note") } },
  { by: JONAS, message: "Add the app", files: { "app/main.txt": twelve("main") } },
  { by: MIRA, message: "Write the plan", files: { "plan.txt": twelve("plan") } },
] };

const BRANCHES = ["b1", "b2", "b3", "b4", "b5"];

const lines = (text) => text.split("\n").slice(0, -1);
const unclear = (text) => new Set(lines(text)).size < lines(text).length; // two conflict blocks repeat "=======" too
// Keeps the first copy of each line.
const once = (text) => [...new Set(lines(text))].map((l) => l + "\n").join("");

function facts(w) {
  const repo = w.repos[w.me], work = repo.work;
  return {
    repo, work,
    op: work.op ? work.op.kind : undefined,
    conflicted: Object.keys(work.index).filter((p) => !work.index[p].id).sort(),
    branches: Object.keys(repo.refs).filter((r) => r.startsWith("refs/heads/")).map((r) => r.slice(11)),
    files: Object.keys(work.files).sort(),
    // Files with conflict markers or a repeated line. Git lines up repeated lines its own way.
    marked: Object.keys(work.files).sort().filter((p) => unclear(work.files[p])),
    paths: [...new Set([...Object.keys(work.files), ...Object.keys(work.index)])].sort(),
    // Branches and commits that HEAD's history does not have yet, so a merge or a copy has work to do.
    ahead: (kind) => {
      const head = headId(repo), names = kind === "branch" ? Object.keys(repo.refs).filter((r) => r.startsWith("refs/heads/")) : Object.keys(repo.commits);
      return names.filter((x) => !isAncestor(w.objects, kind === "branch" ? repo.refs[x] : x, head)).map((x) => (kind === "branch" ? x.slice(11) : x.slice(0, 7)));
    },
  };
}

// Three times in four, a branch or commit that HEAD does not have. Otherwise any revision.
function newer(r, f, kind) {
  const list = r.int(4) < 3 ? f.ahead(kind) : [];
  return list.length && r.int(20) ? r.pick(list) : rev(r, f);
}

// A branch, HEAD~n or a short id. One time in twenty, a name that does not exist.
function rev(r, f) {
  if (r.int(20) === 0) return "nope";
  const k = r.int(10);
  if (k < 6 && f.branches.length > 1) return r.pick(f.branches);
  if (k < 8) return `HEAD~${1 + r.int(3)}`;
  return r.pick(Object.keys(f.repo.commits)).slice(0, 7);
}
// Three times in four a branch that exists, so switches and merges mostly do something.
const branchName = (r, f) => (r.int(20) === 0 ? "nope" : r.int(4) < 3 ? r.pick(f.branches) : r.pick(BRANCHES));
const path = (r, f) => (r.int(20) === 0 ? "nope.txt" : r.pick(f.paths));

// A change to one line of a text: replaced, added after it, or removed. The new line is unique in the walk.
function changeLine(r, text, n, tag = "line") {
  const all = lines(text);
  const fresh = `${r.pick(WORDS)} ${tag} ${n}`;
  if (!all.length) return fresh + "\n";
  const i = r.int(all.length), k = r.int(10);
  if (k < 6) all[i] = fresh;
  else if (k < 8 || all.length < 4) all.splice(i + 1, 0, fresh);
  else all.splice(i, 1);
  return all.join("\n") + "\n";
}

function lineEdit(r, w, f, n) {
  const clear = f.files.filter((p) => !f.marked.includes(p));
  if (!clear.length) return { type: "edit", path: `new${n}.txt`, text: `new file ${n}\n` };
  const p = r.pick(clear);
  return { type: "edit", path: p, text: changeLine(r, f.work.files[p], n) };
}

// Jonas pushes a clear line edit to the original's main, as a teammate would.
function teammate(r, w, n) {
  const files = filesAt(w.objects, w.repos["lumen-dev/lumen"].refs["refs/heads/main"]), p = r.pick(Object.keys(files).sort());
  return { type: "push", by: "jonas", repo: "lumen-dev/lumen", branch: "main", message: `Team change ${n}`, files: { [p]: changeLine(r, blobText(w.objects, files[p]), n, "team") } };
}

const message = (n) => `"Change ${n}"`;

// Clears an unclear file: one side of each conflict, each line once. Or stages a resolved file.
function resolve(r, f) {
  if (f.marked.length) {
    const p = r.pick(f.marked), text = f.work.files[p];
    return { type: "edit", path: p, text: once(/^<<<<<<< /m.test(text) ? pickSide(text, r.pick(["ours", "theirs", "both"])) : text) };
  }
  const p = r.pick(f.conflicted), text = f.work.files[p];
  if (text !== undefined && /^<<<<<<< /m.test(text) && r.int(2)) return { type: "edit", path: p, text: once(pickSide(text, r.pick(["ours", "theirs", "both"]))) };
  return `git add ${p}`; // sometimes with the markers still in, the way a learner does
}
// Never stage, commit or stash an unclear file, so history keeps only clear line edits.
const clean = (make) => (r, w, f, n) => (f.marked.length ? resolve(r, f) : make(r, w, f, n));

const MOVES = [
  [22, () => true, (r, w, f, n) => lineEdit(r, w, f, n)],
  [4, () => true, (r, w, f, n) => (r.int(2) && f.files.length > 1
    ? { type: "edit", path: r.pick(f.files), text: null }
    : { type: "edit", path: `${r.int(2) ? "app/" : ""}new${n}.txt`, text: `new file ${n}\nsecond line ${n}\n` })],
  [10, () => true, clean((r, w, f) => r.pick([`git add ${path(r, f)}`, `git add ${path(r, f)}`, "git add .", "git add -A"]))],
  [4, () => true, (r, w, f) => r.pick([`git restore ${path(r, f)}`, `git restore --staged ${path(r, f)}`, "git restore ."])],
  [10, () => true, (r, w, f, n) => `git commit -m ${message(n)}`],
  [6, () => true, clean((r, w, f, n) => `git commit -am ${message(n)}`)],
  [3, () => true, (r, w, f, n) => (r.int(2) ? `git commit --amend -m ${message(n)}` : "git commit --amend --no-edit")],
  [4, () => true, (r, w, f) => r.pick([`git checkout ${branchName(r, f)}`, `git checkout ${rev(r, f)}`, `git checkout -b ${r.pick(BRANCHES)}`,
    `git checkout ${path(r, f)}`, `git checkout -- ${path(r, f)}`])],
  [6, () => true, (r, w, f) => r.pick([
    `git branch ${r.pick(BRANCHES)}`, `git branch ${r.pick(BRANCHES)} ${rev(r, f)}`, `git branch -d ${branchName(r, f)}`, `git branch -D ${branchName(r, f)}`,
    `git branch -m ${branchName(r, f)} ${r.pick(BRANCHES)}`, `git branch -m ${r.pick(BRANCHES)}`, `git branch -f ${r.pick(BRANCHES)} ${rev(r, f)}`])],
  [12, () => true, (r, w, f) => r.pick([
    `git switch ${branchName(r, f)}`, `git switch ${branchName(r, f)}`, `git switch -c ${r.pick(BRANCHES)}`, `git switch -c ${r.pick(BRANCHES)} ${rev(r, f)}`,
    `git switch --detach ${rev(r, f)}`, "git switch -"])],
  [6, (f) => !f.op, (r, w, f) => `git merge ${r.pick(["", "", "--no-ff ", "--ff-only ", "--squash "])}${newer(r, f, "branch")}`],
  [3, (f) => !f.op, (r, w, f) => `git cherry-pick ${newer(r, f, "commit")}`],
  [2, (f) => !f.op, (r, w, f) => `git revert ${rev(r, f)}`],
  [2, (f) => !f.op || f.op === "cherry-pick" || f.op === "revert", (r, w, f) => `git cherry-pick ${newer(r, f, "commit")} ${newer(r, f, "commit")}`],
  [2, (f) => !f.op || f.op === "cherry-pick" || f.op === "revert", (r, w, f) => `git revert ${rev(r, f)} ${rev(r, f)}`],
  [5, (f) => !f.op, (r, w, f) => (r.int(10) < 7 ? `git rebase ${newer(r, f, "branch")}` : `git rebase --onto ${newer(r, f, "branch")} ${rev(r, f)}`)],
  [6, (f) => f.op, (r, w, f) => `git ${f.op} ${r.pick(f.op === "merge" ? ["--continue", "--abort", "--quit"] : ["--continue", "--continue", "--abort", "--skip", "--quit"])}`],
  [5, () => true, (r, w, f) => `git reset ${r.pick(["--soft ", "--mixed ", "--hard ", ""])}${r.int(4) ? rev(r, f) : "HEAD"}`],
  [5, () => true, (r, w, f, n) => {
    const line = r.pick(["git stash", "git stash", `git stash push -m "Stash ${n}"`, "git stash pop", "git stash pop", "git stash apply", "git stash drop"]);
    return f.marked.length && !/ (pop|apply|drop)$/.test(line) ? resolve(r, f) : line;
  }],
  [10, (f) => f.conflicted.length || f.marked.length, (r, w, f) => resolve(r, f)],
  [3, () => true, (r) => r.pick(["git status", "git log --oneline", "git diff"])],
  [3, () => true, (r) => `git fetch ${r.pick(["", "origin", "upstream", "--all", "--prune", "upstream --prune"])}`.trim()],
  [3, (f) => !f.op, clean((r) => `git pull ${r.pick(["", "--rebase ", "--rebase ", "--no-rebase ", "--no-rebase ", "--ff-only "])}${r.pick(["", "upstream main", "upstream main", "origin main"])}`.trim())],
  [4, () => true, (r, w, f) => r.pick(["git push", "git push", `git push -u origin ${r.pick(f.branches)}`, `git push -u origin ${r.pick(f.branches)}`,
    "git push --force-with-lease", "git push --force", `git push origin --delete ${branchName(r, f)}`])],
  [2, () => true, (r, w, f, n) => teammate(r, w, n)],
  [6, (f) => f.conflicted.length, (r, w, f) => `git ${r.pick(["checkout", "restore"])} --${r.pick(["ours", "theirs"])} ${r.pick([r.pick(f.conflicted), r.pick(f.conflicted), path(r, f), "."])}`],
];

// The next random input for this world: a command line or an edit.
export function nextInput(r, w, n) {
  const f = facts(w);
  const open = MOVES.filter(([, when]) => when(f));
  let k = r.next() * open.reduce((s, [weight]) => s + weight, 0);
  for (const [weight, , make] of open) {
    if ((k -= weight) < 0) return make(r, w, f, n);
  }
  return "git status";
}

const BITS = ["git", "git", "commit", "switch", "branch", "merge", "stash", "rebase", "reset", "log", "-m", "-c", "-d", "--", "--hard", "--onto", "--abort",
  "'", '"', "\\", "HEAD~", "@{", "stash@{9}", "..", "b1", "-x", "--what=1", "a\tb", "~", "^", ":", "*", "notes.txt", "nope"];

// A line of random words, flags and quote characters.
export function garbage(r) {
  return Array.from({ length: 1 + r.int(6) }, () => r.pick(BITS)).join(r.pick([" ", " ", "  "]));
}

// Runs a walk in the simulator and in real git, comparing exit code and state after every input.
export function runWalk(seed, steps) {
  const r = rng(seed), world = sim.createWorld(WALK_SEED), real = openReal(WALK_SEED);
  const inputs = [];
  let skipped = 0;
  try {
    compare(simState(world), realState(real), `walk ${seed}: start`);
    for (let n = 0; n < steps; n++) {
      const input = nextInput(r, world, n);
      inputs.push(input);
      try {
        if (!step(world, real, input, `walk ${seed}: step ${n + 1}`, { text: false })) skipped++;
      } catch (e) {
        e.message += `\ninputs so far: ${JSON.stringify(inputs)}`;
        throw e;
      }
    }
  } finally { real.close(); }
  return { skipped, inputs };
}
