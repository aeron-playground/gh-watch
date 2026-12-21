import { fail, inRepo, parseArgs, type Ctx, type TopHandler } from "../cli.ts";
import { fetchFrom } from "../git/fetch.ts";
import { mergeWith } from "../git/merge.ts";
import { switchTo } from "../git/switch.ts";
import { unknownSub } from "./index.ts";
import { closePr, mergePr, prCommits, prMergeable, tipOf } from "../github.ts";
import { commitAt } from "../objects.ts";
import { inProject, slugOf } from "../places.ts";
import { headBranch } from "../refs.ts";
import { isAncestor } from "../revs.ts";
import { plural, subjectOf } from "../text.ts";
import { LOGIN, type PullRequest, type World } from "../world.ts";

const BRANCH = "refs/heads/";
const own = <T>(o: Record<string, T> | undefined, k: string): T | undefined => (o && Object.hasOwn(o, k) ? o[k] : undefined);
export const prAddress = (pr: PullRequest) => `https://github.com/${pr.base.repo}/pull/${pr.number}`;
export const headLabel = (pr: PullRequest) => `${pr.head.repo.split("/")[0]}:${pr.head.branch}`;

// The project's GitHub repo and branch for the branch you are on, from what it follows.
function pushedTo(ctx: Ctx): { repo: string; branch: string } | null {
  const current = headBranch(ctx.repo);
  const follows = current === null ? undefined : own(ctx.repo.track, current);
  const address = follows && own(ctx.repo.remotes, follows.remote);
  const repo = address ? slugOf(address) : null;
  return repo && follows ? { repo, branch: follows.merge.slice(BRANCH.length) } : null;
}

// Where the project's PRs live: the original that origin was forked from, or origin itself.
function baseRepo(ctx: Ctx): string {
  const w = ctx.world, remotes = ctx.repo.remotes ?? {};
  const first = own(remotes, "origin") ?? Object.values(remotes)[0];
  const slug = first ? slugOf(first) : null;
  if (!slug || !Object.hasOwn(w.repos, slug)) fail("gh.no-repo", 1, "this project has no GitHub repository yet. Clone one, or add a remote first.");
  return own(w.github.parents, slug) ?? slug;
}

const defaultBranch = (w: World, slug: string) => w.repos[slug].head.slice(BRANCH.length);

function byNumber(ctx: Ctx, word: string): PullRequest {
  const n = /^#?\d+$/.test(word) ? Number(word.replace("#", "")) : NaN;
  if (Number.isNaN(n)) fail("sim.not-supported", 2, `Name the pull request by its number, like: gh pr view 1`);
  const base = baseRepo(ctx);
  const pr = ctx.world.github.prs.find((p) => p.base.repo === base && p.number === n);
  return pr ?? fail("gh.no-pr", 1, `could not find pull request #${n}`);
}

// The PR for the branch you are on: the open one, else the newest.
function forCurrent(ctx: Ctx): PullRequest {
  const at = pushedTo(ctx);
  const mine = at ? ctx.world.github.prs.filter((p) => p.head.repo === at.repo && p.head.branch === at.branch) : [];
  const pr = mine.find((p) => p.state === "open") ?? mine[mine.length - 1];
  return pr ?? fail("gh.no-pr", 1, `no pull requests found for branch "${headBranch(ctx.repo) ?? "HEAD"}"`);
}

// What the reviewers say, as one word for gh pr status: the newest review from each person counts.
function reviewWord(pr: PullRequest): string {
  if (pr.state !== "open") return pr.state === "merged" ? "Merged" : "Closed";
  const last = new Map<string, string>();
  for (const r of pr.reviews) if (r.state !== "comment") last.set(r.by, r.state);
  const states = [...last.values()];
  return states.includes("changes") ? "Changes requested" : states.includes("approve") ? "Approved" : "Review required";
}

const SAID = { approve: "approved", changes: "requested changes", comment: "commented" } as const;
const STATE = { open: "Open", merged: "Merged", closed: "Closed" } as const;

// gh pr create: opens a PR from the branch you pushed into the original's default branch.
function create(ctx: Ctx, argv: string[]): void {
  const a = parseArgs(argv, { "--fill": "flag", "-f": "flag", "--title": "value", "-t": "value", "--body": "value", "-b": "value" },
    { "-f": "--fill", "-t": "--title", "-b": "--body" });
  if (a.args.length || a.paths) fail("sim.not-supported", 2, "gh pr create takes --fill, or --title and --body.");
  const last = (v: string[] | boolean | undefined) => (Array.isArray(v) ? v[v.length - 1] : undefined);
  const fill = a.opts["--fill"] === true, title = last(a.opts["--title"]), body = last(a.opts["--body"]);
  if (!fill && (title === undefined || body === undefined)) fail("gh.need-title", 1, "must provide --title and --body (or --fill) when not running interactively");
  const w = ctx.world, current = headBranch(ctx.repo);
  if (current === null) fail("gh.detached", 1, "you are not on a branch. Switch to the branch you pushed: git switch <branch>");
  const at = pushedTo(ctx);
  const base = { repo: at ? own(w.github.parents, at.repo) ?? at.repo : baseRepo(ctx), branch: "" };
  base.branch = defaultBranch(w, base.repo);
  if (current === base.branch) fail("gh.on-base", 1, `aborted: you are on the base branch "${base.branch}". Make a new branch first: git switch -c <name>`);
  if (!at || !Object.hasOwn(w.repos, at.repo) || !tipOf(w, at)) fail("gh.not-pushed", 1, "aborted: you must first push the current branch to a remote, or use the --head flag");
  const pr: PullRequest = { number: 0, title: "", body: "", by: LOGIN, base, head: at, state: "open", reviews: [] };
  const twin = w.github.prs.find((p) => p.state === "open" && p.head.repo === at.repo && p.head.branch === at.branch && p.base.repo === base.repo && p.base.branch === base.branch);
  if (twin) fail("gh.pr-exists", 1, `a pull request for branch "${headLabel(twin)}" into branch "${base.branch}" already exists:`, prAddress(twin));
  const ids = prCommits(w, pr);
  if (!ids.length) fail("gh.no-commits", 1, `No commits between ${base.repo.split("/")[0]}:${base.branch} and ${headLabel(pr)}`);
  // --fill: one commit gives its subject and body. Several give the branch name and a list of subjects.
  const messages = ids.map((id) => commitAt(w.objects, id).message);
  const rest = (m: string) => m.replace(/^\s*\n/, "").split(/\n\s*\n/).slice(1).join("\n\n").trim();
  pr.title = title ?? (ids.length === 1 ? subjectOf(messages[0]) : at.branch.replace(/[-_]/g, " ").replace(/^./, (s) => s.toUpperCase()));
  pr.body = body ?? (ids.length === 1 ? rest(messages[0]) : messages.map((m) => `- ${subjectOf(m)}`).join("\n"));
  pr.number = w.github.prs.filter((p) => p.base.repo === base.repo).length + 1;
  w.github.prs.push(pr);
  ctx.emit({ type: "pr", number: pr.number, change: "opened" });
  ctx.err("");
  ctx.err(`Creating pull request for ${headLabel(pr)} into ${base.branch} in ${base.repo}`);
  ctx.err("");
  ctx.out(prAddress(pr));
}

// gh pr view [N]: the title, who wants to merge what, the body, the reviews and the address.
function show(ctx: Ctx, argv: string[]): void {
  const a = parseArgs(argv, {}, {});
  if (a.args.length > 1 || a.paths) fail("sim.not-supported", 2, "Name one pull request, like: gh pr view 1");
  const pr = a.args.length ? byNumber(ctx, a.args[0]) : forCurrent(ctx);
  const w = ctx.world, n = prCommits(w, pr).length;
  ctx.out(`${pr.title} #${pr.number}`);
  ctx.out(`${STATE[pr.state]} • ${pr.by} wants to merge ${plural(n, "commit", "commits")} into ${pr.base.branch} from ${headLabel(pr)}`);
  if (pr.body) { ctx.out(""); for (const l of pr.body.split("\n")) ctx.out(l); }
  if (pr.reviews.length) ctx.out("");
  for (const r of pr.reviews) ctx.out(`${r.by} ${SAID[r.state]}${r.text ? `: ${r.text}` : ""}`);
  if (pr.state === "open" && !prMergeable(w, pr)) { ctx.out(""); ctx.out(`This branch has conflicts with ${pr.base.branch}. They must be fixed before it can be merged.`); }
  ctx.out("");
  ctx.out(`View this pull request on GitHub: ${prAddress(pr)}`);
}

// gh pr list: the open PRs of the project's repository.
function list(ctx: Ctx, argv: string[]): void {
  const a = parseArgs(argv, {}, {});
  if (a.args.length || a.paths) fail("sim.not-supported", 2, "The simulator's gh pr list takes no options.");
  const base = baseRepo(ctx);
  const open = ctx.world.github.prs.filter((p) => p.base.repo === base && p.state === "open");
  if (!open.length) { ctx.err(`no open pull requests in ${base}`); return; }
  ctx.out("");
  ctx.out(`Showing ${plural(open.length, "open pull request", "open pull requests")} in ${base}`);
  ctx.out("");
  const id = Math.max(...open.map((p) => `#${p.number}`.length)), title = Math.max(...open.map((p) => p.title.length));
  for (const p of open) ctx.out(`${`#${p.number}`.padEnd(id)}  ${p.title.padEnd(title)}  ${headLabel(p)}`);
}

// gh pr status: the PR for the branch you are on, and the open PRs you made.
function status(ctx: Ctx, argv: string[]): void {
  if (argv.length) fail("sim.not-supported", 2, "The simulator's gh pr status takes no options.");
  const base = baseRepo(ctx), w = ctx.world;
  const line = (p: PullRequest) => [`  #${p.number}  ${p.title} [${headLabel(p)}]`, `  - ${reviewWord(p)}${p.state === "open" && !prMergeable(w, p) ? " - Conflicts with " + p.base.branch : ""}`];
  ctx.out(""); ctx.out(`Relevant pull requests in ${base}`); ctx.out("");
  ctx.out("Current branch");
  const current = headBranch(ctx.repo);
  let mine: PullRequest | null = null;
  try { mine = forCurrent(ctx); } catch { mine = null; }
  for (const l of mine ? line(mine) : [`  There is no pull request associated with [${current ?? "HEAD"}]`]) ctx.out(l);
  ctx.out(""); ctx.out(`Created by ${LOGIN}`);
  const made = w.github.prs.filter((p) => p.base.repo === base && p.by === LOGIN && p.state === "open");
  if (!made.length) ctx.out("  You have no open pull requests");
  for (const p of made) for (const l of line(p)) ctx.out(l);
}

// gh pr checkout N: fetches the PR's branch from the remote that points at its repo, then switches to it.
function checkout(ctx: Ctx, argv: string[]): number | void {
  const a = parseArgs(argv, {}, {});
  if (a.args.length !== 1 || a.paths) fail("sim.not-supported", 2, "Name one pull request, like: gh pr checkout 1");
  const pr = byNumber(ctx, a.args[0]), w = ctx.world, b = pr.head.branch;
  const remotes = ctx.repo.remotes ?? {};
  const remote = Object.keys(remotes).find((r) => slugOf(remotes[r]) === pr.head.repo);
  if (remote === undefined) {
    fail("sim.not-supported", 2, `No remote here points at ${pr.head.repo}, where this pull request's branch lives. Add one first: git remote add ${pr.head.repo.split("/")[0]} https://github.com/${pr.head.repo}.git`);
  }
  if (!tipOf(w, pr.head)) fail("gh.no-branch", 1, `the branch ${b} of ${pr.head.repo} is gone, so this pull request cannot be checked out`);
  fetchFrom(ctx, remote, b);
  const label = `refs/remotes/${remote}/${b}`, theirs = ctx.repo.refs[label];
  if (!Object.hasOwn(ctx.repo.refs, BRANCH + b)) return switchTo(ctx, ["--track", `${remote}/${b}`]);
  const code = switchTo(ctx, [b]);
  if (code) return code;
  const mine = ctx.repo.refs[BRANCH + b];
  // gh fast-forwards your branch to the PR's. When both have changed, it leaves yours alone.
  if (mine !== theirs && isAncestor(w.objects, mine, theirs)) {
    return mergeWith(ctx, theirs, { label: `${remote}/${b}`, message: "", reflog: `merge ${label}`, ff: "only", squash: false, given: false });
  }
  if (mine !== theirs && !isAncestor(w.objects, theirs, mine)) ctx.note(`Your ${b} and the pull request's have both changed. To join them: git pull`);
}

// gh pr merge N --merge|--squash|--rebase: you press GitHub's button as the maintainer.
function merge(ctx: Ctx, argv: string[]): void {
  const a = parseArgs(argv, { "--merge": "flag", "-m": "flag", "--squash": "flag", "-s": "flag", "--rebase": "flag", "-r": "flag" }, { "-m": "--merge", "-s": "--squash", "-r": "--rebase" });
  if (a.args.length !== 1 || a.paths) fail("sim.not-supported", 2, "Name one pull request and a way, like: gh pr merge 1 --merge");
  const hows = (["merge", "squash", "rebase"] as const).filter((h) => a.opts[`--${h}`] === true);
  if (hows.length > 1) fail("gh.need-method", 1, "only one of --merge, --rebase, or --squash can be enabled");
  if (!hows.length) fail("gh.need-method", 1, "--merge, --rebase, or --squash required when not running interactively");
  const pr = byNumber(ctx, a.args[0]), w = ctx.world;
  mergePr(ctx, pr, w.maintainer, hows[0]);
  ctx.out(`✓ ${{ merge: "Merged", squash: "Squashed and merged", rebase: "Rebased and merged" }[hows[0]]} pull request #${pr.number} (${pr.title})`);
  ctx.note(`You pressed the button as ${w.maintainer}, who looks after ${pr.base.repo}. On GitHub, only people who can write to it can merge.`);
}

// gh pr close N: the PR is closed and its branch stays.
function close(ctx: Ctx, argv: string[]): void {
  const a = parseArgs(argv, {}, {});
  if (a.args.length !== 1 || a.paths) fail("sim.not-supported", 2, "Name one pull request, like: gh pr close 1");
  const pr = byNumber(ctx, a.args[0]);
  if (pr.state === "merged") fail("gh.pr-not-open", 1, `Pull request #${pr.number} can't be closed because it was already merged`);
  closePr(ctx, pr);
  ctx.out(`✓ Closed pull request #${pr.number} (${pr.title})`);
}

const SUBS: Record<string, (ctx: Ctx, argv: string[]) => number | void> = { create, view: show, list, status, checkout, merge, close };

// gh pr: pretend gh's pull requests. They live in the world, not in git.
export const pr: TopHandler = (env, argv) => {
  const [sub, ...rest] = argv;
  if (sub === undefined) fail("sim.not-supported", 2, `The simulator's gh pr knows: ${Object.keys(SUBS).join(", ")}.`);
  if (!Object.hasOwn(SUBS, sub)) unknownSub("pr", sub, Object.keys(SUBS));
  if (!inProject(env.world)) fail("gh.no-repo", 1, "this is not a git project. Go into one first: cd lumen");
  return SUBS[sub](inRepo(env), rest);
};
