import { Fail, fail, parseArgs, type Ctx, type Handler } from "../cli.ts";
import { copyCommits } from "../copy.ts";
import { byteOrder } from "../objects.ts";
import { slugOf } from "../places.ts";
import { headBranch, short } from "../refs.ts";
import { isAncestor } from "../revs.ts";
import { shortLabel } from "../track.ts";
import { NOT_A_REPO } from "./push.ts";

const BRANCH = "refs/heads/";
type Row = { flag: string; summary: string; from: string; to: string; note?: string };

// Brings a remote's branches into its labels: refs/remotes/<remote>/*. With `only`, one branch.
export function fetchFrom(ctx: Ctx, remote: string, only?: string, prune = false): number {
  const w = ctx.world, repo = ctx.repo, store = w.objects;
  const address = repo.remotes && Object.hasOwn(repo.remotes, remote) ? repo.remotes[remote] : undefined;
  if (address === undefined) fail("remote.not-a-repo", 128, ...NOT_A_REPO(remote));
  const slug = slugOf(address);
  if (!slug) fail("sim.not-supported", 2, `The simulator has only GitHub, and ${remote} points somewhere else.`);
  const hosted = Object.hasOwn(w.repos, slug) ? w.repos[slug] : undefined;
  if (!hosted) fail("remote.not-found", 128, "remote: Repository not found.", `fatal: repository '${address.replace(/\/$/, "")}/' not found`);
  const one = only?.replace(/^refs\/heads\//, "");
  if (one !== undefined && !Object.hasOwn(hosted.refs, BRANCH + one)) fail("fetch.no-remote-ref", 128, `fatal: couldn't find remote ref ${only}`);
  const pre = `refs/remotes/${remote}/`;
  const rows: Row[] = [];
  if (prune && one === undefined) {
    for (const label of Object.keys(repo.refs).sort(byteOrder)) {
      if (!label.startsWith(pre) || Object.hasOwn(hosted.refs, BRANCH + label.slice(pre.length))) continue;
      delete repo.refs[label];
      rows.push({ flag: "-", summary: "[deleted]", from: "(none)", to: shortLabel(label) });
    }
  }
  if (one !== undefined) rows.push({ flag: "*", summary: "branch", from: one, to: "FETCH_HEAD" });
  const tips: string[] = [];
  for (const full of Object.keys(hosted.refs).filter((r) => r.startsWith(BRANCH)).sort(byteOrder)) {
    const name = full.slice(BRANCH.length);
    if (one !== undefined && name !== one) continue;
    const label = pre + name, id = hosted.refs[full], to = shortLabel(label);
    const old = Object.hasOwn(repo.refs, label) ? repo.refs[label] : undefined;
    tips.push(id);
    if (old === id) continue;
    if (old === undefined) rows.push({ flag: "*", summary: "[new branch]", from: name, to });
    else if (isAncestor(store, old, id)) rows.push({ flag: " ", summary: `${short(store, old)}..${short(store, id)}`, from: name, to });
    else rows.push({ flag: "+", summary: `${short(store, old)}...${short(store, id)}`, from: name, to, note: "forced update" });
    repo.refs[label] = id;
  }
  // Git 2.48 and newer also make <remote>/HEAD when it is missing, on a full fetch.
  const head = hosted.head.startsWith(BRANCH) ? pre + hosted.head.slice(BRANCH.length) : null;
  const sym = (repo.sym ??= {});
  if (one === undefined && head !== null && !Object.hasOwn(sym, pre + "HEAD") && Object.hasOwn(repo.refs, head)) sym[pre + "HEAD"] = head;
  const ids = copyCommits(w, slug, ctx.name, tips);
  if (ids.length) ctx.emit({ type: "transfer", from: slug, to: ctx.name, ids });
  if (!rows.length) return 0;
  ctx.err(`From ${address.replace(/\/$/, "").replace(/\.git$/, "")}`);
  const width = Math.max(10, ...rows.map((r) => r.from.length));
  for (const r of rows) ctx.err(` ${r.flag} ${r.summary.padEnd(17)} ${r.from.padEnd(width)} -> ${r.to}${r.note ? `  (${r.note})` : ""}`);
  return 0;
}

// git fetch [--all | <remote> [<branch>]] [--prune].
export const fetch: Handler = (ctx, argv) => {
  const a = parseArgs(argv, { "--all": "flag", "--prune": "flag", "-p": "flag" }, { "-p": "--prune" });
  if (a.paths) fail("sim.not-supported", 2, "git fetch takes no file names.");
  const prune = a.opts["--prune"] === true, remotes = ctx.repo.remotes ?? {};
  if (a.opts["--all"] === true) {
    if (a.args.length) fail("sim.not-supported", 2, "With --all, name no remote: git fetch --all");
    const names = Object.keys(remotes);
    let failed = false;
    for (const r of names) {
      if (names.length > 1) ctx.out(`Fetching ${r}`); // with one remote, git names none
      try { fetchFrom(ctx, r, undefined, prune); } catch (e) {
        if (!(e instanceof Fail) || e.code.startsWith("sim.")) throw e;
        for (const l of e.lines) ctx.err(l);
        ctx.err(`error: could not fetch ${r}`); // git goes on to the next remote and keeps what came in
        failed = true;
      }
    }
    return failed ? ctx.stop("fetch.some-failed", 1) : 0;
  }
  const [word, only, ...more] = a.args;
  if (more.length) fail("sim.not-supported", 2, "The simulator fetches one branch at a time, like: git fetch origin main");
  if (word !== undefined && (word.includes("://") || slugOf(word))) fail("sim.not-supported", 2, "Fetch from a remote by its name, like: git fetch upstream. To add one, type git remote add.");
  if (only !== undefined && (only.includes(":") || only.includes("*"))) fail("sim.not-supported", 2, "Name one branch to fetch, like: git fetch origin main");
  if (word !== undefined) return fetchFrom(ctx, word, only, prune);
  const current = headBranch(ctx.repo);
  const remote = (current !== null && ctx.repo.track && Object.hasOwn(ctx.repo.track, current) ? ctx.repo.track[current].remote : undefined) ?? "origin";
  if (!Object.hasOwn(remotes, remote)) return 0; // with no remote to use, git fetch does nothing
  return fetchFrom(ctx, remote, undefined, prune);
};
