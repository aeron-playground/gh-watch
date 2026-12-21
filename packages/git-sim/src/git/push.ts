import { headMoved } from "../github.ts";
import { fail, parseArgs, type Ctx, type Handler } from "../cli.ts";
import { copyCommits } from "../copy.ts";
import { slugOf } from "../places.ts";
import { branchNameProblem, headBranch, short } from "../refs.ts";
import { find, isAncestor } from "../revs.ts";
import { follow } from "../track.ts";
import { LOGIN, NO_ID } from "../world.ts";

// One thing to push. src null deletes. lease is the id the remote branch must still have (NO_ID: must not exist).
export interface PushSpec { src: string | null; dst: string; force: boolean; lease?: string }

type Reason = "non-fast-forward" | "fetch-first" | "stale";
interface Plan { full: string; dst: string; show: string; old: string | null; id: string | null; branch: string | null; state: "same" | "new" | "ff" | "forced" | "deleted" | Reason }

const BRANCH = "refs/heads/";
const WORDS: Record<Reason, string> = { "non-fast-forward": "non-fast-forward", "fetch-first": "fetch first", stale: "stale info" };

// A row of git's push table: a flag, a summary padded to 17, then the refs.
const row = (flag: string, summary: string, refs: string) => ` ${flag} ${summary.padEnd(17)} ${refs}`;

export const NOT_A_REPO = (remote: string) => [`fatal: '${remote}' does not appear to be a git repository`, "fatal: Could not read from remote repository.", "",
  "Please make sure you have the correct access rights", "and the repository exists."];

// Pushes to a remote by name: checks the place, then each branch, then moves what may move.
export function pushTo(ctx: Ctx, remote: string, specs: PushSpec[], setUpstream = false): number {
  const w = ctx.world, store = w.objects;
  const address = ctx.repo.remotes && Object.hasOwn(ctx.repo.remotes, remote) ? ctx.repo.remotes[remote] : undefined;
  if (address === undefined) fail("remote.not-a-repo", 128, ...NOT_A_REPO(remote));
  const slug = slugOf(address);
  if (!slug) fail("sim.not-supported", 2, `The simulator has only GitHub, and ${remote} points somewhere else.`);
  const hosted = Object.hasOwn(w.repos, slug) ? w.repos[slug] : undefined;
  const bare = address.replace(/\/$/, "");
  if (!hosted) fail("remote.not-found", 128, "remote: Repository not found.", `fatal: repository '${bare}/' not found`);
  const fullOf = (dst: string) => (dst.startsWith("refs/") ? dst : BRANCH + dst);
  if (slug.split("/")[0] !== LOGIN) {
    ctx.err(`remote: Permission to ${slug}.git denied to ${LOGIN}.`);
    ctx.err(`fatal: unable to access '${bare}/': The requested URL returned error: 403`);
    ctx.emit({ type: "rejected", repo: ctx.name, to: slug, refs: specs.map((s) => fullOf(s.dst)), reason: "no-rights" });
    return ctx.stop("remote.no-rights", 128);
  }
  const failed = (code: "push.bad-src" | "push.bad-dst" | "push.no-remote-ref", ...lines: string[]): number => {
    for (const line of [...lines, `error: failed to push some refs to '${address}'`]) ctx.err(line);
    return ctx.stop(code, 1);
  };
  const plans: Plan[] = [];
  for (const spec of specs) {
    const full = fullOf(spec.dst);
    if (!full.startsWith(BRANCH)) fail("sim.not-supported", 2, "The simulator pushes branches only, like fix or refs/heads/fix.");
    const dst = full.slice(BRANCH.length);
    if (branchNameProblem(dst)) fail("sim.not-supported", 2, `The simulator takes branch names made of letters, digits, dot, dash, underscore and slash. "${dst}" has something else.`);
    const old = Object.hasOwn(hosted.refs, full) ? hosted.refs[full] : null;
    const stale = spec.lease !== undefined && (old ?? NO_ID) !== spec.lease;
    if (spec.src === null) {
      if (old === null) return failed("push.no-remote-ref", `error: unable to delete '${dst}': remote ref does not exist`);
      if (full === hosted.head) fail("sim.not-supported", 2, "GitHub keeps the project's main branch. The simulator does not let you delete it.");
      plans.push({ full, dst, show: "", old, id: null, branch: null, state: stale ? "stale" : "deleted" });
      continue;
    }
    const src = spec.src;
    const found = find(ctx, src);
    if (!("id" in found)) return failed("push.bad-src", `error: src refspec ${src} does not match any`);
    const local = src === "HEAD" ? headBranch(ctx.repo) : src.startsWith(BRANCH) ? src.slice(BRANCH.length) : src;
    const branch = local !== null && Object.hasOwn(ctx.repo.refs, BRANCH + local) ? local : null;
    if (old === null && !spec.dst.startsWith("refs/") && branch === null) {
      return failed("push.bad-dst", "error: The destination you provided is not a full refname (i.e.,", 'starting with "refs/"). We tried to guess what you meant by:', "",
        `- Looking for a ref that matches '${dst}' on the remote side.`, `- Checking if the <src> being pushed ('${src}')`,
        '  is a ref in "refs/{heads,tags}/". If so we add a corresponding', "  refs/{heads,tags}/ prefix on the remote side.", "",
        "Neither worked, so we gave up. You must fully qualify the ref.");
    }
    const id = found.id;
    // Git's order: already there, then the lease, then new, fast-forward, or forced.
    let state: Plan["state"];
    if (old === id) state = "same";
    else if (stale) state = "stale";
    else if (old === null) state = "new";
    else if (isAncestor(store, old, id)) state = "ff";
    else if (spec.force || spec.lease !== undefined) state = "forced";
    else state = Object.hasOwn(ctx.repo.commits, old) ? "non-fast-forward" : "fetch-first";
    plans.push({ full, dst, show: src.startsWith(BRANCH) ? src.slice(BRANCH.length) : src, old, id, branch, state });
  }
  const refused = plans.filter((p) => p.state in WORDS);
  const moving = plans.filter((p) => p.state !== "same" && !(p.state in WORDS));
  for (const p of moving) {
    if (p.state !== "new" || p.full === hosted.head) continue;
    ctx.err("remote: ");
    ctx.err(`remote: Create a pull request for '${p.dst}' on GitHub by visiting:`);
    ctx.err(`remote:      https://github.com/${slug}/pull/new/${p.dst}`);
    ctx.err("remote: ");
  }
  if (moving.length || refused.length) ctx.err(`To ${address}`);
  for (const p of plans) {
    const a = p.old === null ? "" : short(store, p.old), b = p.id === null ? "" : short(store, p.id), refs = `${p.show} -> ${p.dst}`;
    if (p.state === "new") ctx.err(row("*", "[new branch]", refs));
    else if (p.state === "ff") ctx.err(row(" ", `${a}..${b}`, refs));
    else if (p.state === "forced") ctx.err(row("+", `${a}...${b}`, `${refs} (forced update)`));
    else if (p.state === "deleted") ctx.err(row("-", "[deleted]", p.dst));
    else if (p.state in WORDS) ctx.err(row("!", "[rejected]", `${p.id === null ? p.dst : refs} (${WORDS[p.state as Reason]})`));
  }
  // What went through moves on GitHub and in the laptop's label. A branch already there still gets its label.
  const sent: string[] = [];
  for (const p of plans) {
    if (p.state in WORDS) continue;
    const label = `refs/remotes/${remote}/${p.dst}`;
    if (p.id === null) { delete hosted.refs[p.full]; delete ctx.repo.refs[label]; headMoved(ctx, slug, p.dst, true); continue; }
    hosted.refs[p.full] = p.id;
    if (p.state !== "same") headMoved(ctx, slug, p.dst, false);
    sent.push(...copyCommits(w, ctx.name, slug, [p.id]));
    ctx.repo.refs[label] = p.id;
    if (setUpstream && p.branch !== null) follow(ctx, p.branch, label);
  }
  if (sent.length) ctx.emit({ type: "transfer", from: ctx.name, to: slug, ids: sent });
  if (!moving.length && !refused.length) ctx.err("Everything up-to-date");
  if (!refused.length) return 0;
  ctx.err(`error: failed to push some refs to '${address}'`);
  ctx.emit({ type: "rejected", repo: ctx.name, to: slug, refs: refused.map((p) => p.full), reason: refused[0].state as Reason });
  return ctx.stop("push.rejected", 1);
}

// git push [-u] [-f | --force-with-lease] [-d] [<remote> [<refspec>]], with push.default=simple.
export const push: Handler = (ctx, argv) => {
  const a = parseArgs(argv, { "-u": "flag", "--set-upstream": "flag", "-f": "flag", "--force": "flag", "--force-with-lease": "flag", "-d": "flag", "--delete": "flag" },
    { "--set-upstream": "-u", "--force": "-f", "--delete": "-d" });
  if (a.paths) fail("sim.not-supported", 2, "git push takes no file names.");
  const [word, ...refspecs] = a.args;
  const del = a.opts["-d"] === true, force = a.opts["-f"] === true, lease = a.opts["--force-with-lease"] === true;
  if (refspecs.length > 1) fail("sim.not-supported", 2, "The simulator pushes one branch at a time.");
  if (word !== undefined && (word.includes("://") || slugOf(word))) fail("sim.not-supported", 2, "Push to a remote by its name, like: git push origin fix. To add one, type git remote add.");
  const remotes = ctx.repo.remotes ?? {};
  const current = headBranch(ctx.repo);
  const follows = current !== null && ctx.repo.track && Object.hasOwn(ctx.repo.track, current) ? ctx.repo.track[current] : undefined;
  const fetchRemote = follows?.remote ?? "origin"; // where this branch fetches from, as git decides when it picks a push mode
  const remote = word ?? fetchRemote;
  if (word === undefined && !Object.hasOwn(remotes, remote)) {
    fail("push.no-destination", 128, "fatal: No configured push destination.", "Either specify the URL from the command-line or configure a remote repository using", "",
      "    git remote add <name> <url>", "", "and then push using the remote name", "", "    git push <name>", "",
      "To push to multiple remotes at once, configure a remote group using", "", '    git config remotes.<groupname> "<remote1> <remote2>"', "",
      "and then push using the group name", "", "    git push <groupname>", "");
  }
  const leaseOf = (dst: string): string | undefined => {
    if (!lease) return undefined;
    const label = `refs/remotes/${remote}/${dst.replace(/^refs\/heads\//, "")}`;
    return Object.hasOwn(ctx.repo.refs, label) ? ctx.repo.refs[label] : NO_ID;
  };
  let spec: PushSpec;
  if (refspecs.length === 0) {
    if (del) fail("sim.not-supported", 2, "Name the branch to delete, like: git push origin --delete fix");
    if (current === null) {
      fail("push.detached", 128, "fatal: You are not currently on a branch.", "To push the history leading to the current (detached HEAD)", "state now, use", "",
        `    git push ${remote} HEAD:<name-of-remote-branch>`, "");
    }
    // Pushing where the branch fetches from needs an upstream of the same name. Anywhere else gets the same name.
    if (remote === fetchRemote && !follows) {
      fail("push.no-upstream", 128, `fatal: The current branch ${current} has no upstream branch.`, "To push the current branch and set the remote as upstream, use", "",
        `    git push --set-upstream ${remote} ${current}`, "", "To have this happen automatically for branches without a tracking",
        "upstream, see 'push.autoSetupRemote' in 'git help config'.", "");
    }
    if (remote === fetchRemote && follows!.merge !== BRANCH + current) {
      fail("push.other-name", 128, "fatal: The upstream branch of your current branch does not match", "the name of your current branch.  To push to the upstream branch",
        "on the remote, use", "", `    git push ${remote} HEAD:${follows!.merge.replace(/^refs\/heads\//, "")}`, "", "To push to the branch of the same name on the remote, use", "",
        `    git push ${remote} HEAD`, "", "To choose either option permanently, see push.default in 'git help config'.", "",
        "To avoid automatically configuring an upstream branch when its name", "won't match the local branch, see option 'simple' of branch.autoSetupMerge",
        "in 'git help config'.", "");
    }
    spec = { src: current, dst: current!, force, lease: leaseOf(current!) };
  } else {
    let r = refspecs[0], f = force;
    if (r.startsWith("+")) { f = true; r = r.slice(1); }
    if (r.includes("*")) fail("sim.not-supported", 2, "The simulator pushes one branch at a time, so it has no * in names.");
    const colon = r.indexOf(":");
    if (del) {
      if (colon >= 0) fail("sim.not-supported", 2, "With --delete, name only the branch, like: git push origin --delete fix");
      spec = { src: null, dst: r, force: f, lease: leaseOf(r) };
    } else if (colon === 0) spec = { src: null, dst: r.slice(1), force: f, lease: leaseOf(r.slice(1)) };
    else if (colon > 0) {
      const dst = r.slice(colon + 1);
      if (!dst) fail("sim.not-supported", 2, "Name where it goes after the colon, like: git push origin HEAD:fix");
      spec = { src: r.slice(0, colon), dst, force: f, lease: leaseOf(dst) };
    } else {
      const name = r === "HEAD" ? current : r.replace(/^refs\/heads\//, "");
      if (name === null || !Object.hasOwn(ctx.repo.refs, BRANCH + name)) {
        const known = r === "HEAD" ? null : find(ctx, r);
        if (r === "HEAD" || (known !== null && "id" in known)) fail("sim.not-supported", 2, `Name where it goes, like: git push ${remote} ${r}:refs/heads/new-name`);
        spec = { src: r, dst: r, force: f, lease: leaseOf(r) }; // an unknown name: pushTo gives git's error
      } else spec = { src: r, dst: name, force: f, lease: leaseOf(name) };
    }
  }
  return pushTo(ctx, remote, [spec], a.opts["-u"] === true);
};
