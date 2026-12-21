import { fail, type Env, type TopHandler } from "../cli.ts";
import { copyCommits } from "../copy.ts";
import { cloneInto, labelAll } from "../git/clone.ts";
import { inProject, laptopOf, slugOf, urlOf } from "../places.ts";
import { LOGIN } from "../world.ts";

// A repo as gh takes it: owner/name, a GitHub address, or a bare name that means one of yours.
function slugFrom(word: string): string | null {
  if (word.includes("github.com")) return slugOf(word);
  if (/^[A-Za-z0-9_.-]+$/.test(word)) return `${LOGIN}/${word}`;
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(word) ? word.replace(/\.git$/, "") : null;
}

function known(env: Env, word: string): string {
  const slug = slugFrom(word);
  if (!slug) fail("sim.not-supported", 2, `The simulator's gh takes a repository like lumen-dev/lumen. "${word}" is not one.`);
  if (!env.world.repos[slug]) fail("gh.not-found", 1, `could not find the repository ${slug} on GitHub`);
  return slug;
}

// Pretend gh clones a fork and also adds its parent as upstream, then fetches it.
function cloneRepo(env: Env, slug: string): void {
  cloneInto(env, urlOf(slug), slug, slug.split("/")[1]);
  const parent = env.world.github.parents[slug];
  if (!parent) return;
  const laptop = laptopOf(env.world)!;
  laptop.remotes!.upstream = urlOf(parent);
  labelAll(env, laptop, "upstream", parent);
  env.note(`gh also added a remote called upstream for ${parent}, the project you forked, and fetched it.`);
}

const fork: TopHandler = (env, argv) => {
  const w = env.world;
  const clone = argv.includes("--clone");
  const words = argv.filter((a) => a !== "--clone");
  if (words.some((a) => a.startsWith("-"))) fail("sim.not-supported", 2, "The simulator's gh repo fork knows only --clone.");
  if (words.length > 1) fail("sim.not-supported", 2, "Name one repository to fork, like: gh repo fork lumen-dev/lumen");
  let target: string;
  if (words.length) target = known(env, words[0]);
  else {
    const origin = inProject(w) ? laptopOf(w)!.remotes?.origin : undefined;
    const slug = origin === undefined ? null : slugOf(origin);
    if (!slug || !w.repos[slug]) fail("gh.no-repo", 1, "could not tell which repository to fork. Name it, like: gh repo fork lumen-dev/lumen");
    target = slug;
  }
  target = w.github.parents[target] ?? target; // forking your fork means forking what it came from
  const mine = `${LOGIN}/${target.split("/")[1]}`;
  if (w.repos[mine]) env.out(`! ${mine} already exists`);
  else {
    const parent = w.repos[target];
    const refs: Record<string, string> = {};
    for (const [ref, id] of Object.entries(parent.refs)) if (ref.startsWith("refs/heads/")) refs[ref] = id;
    w.repos[mine] = { commits: {}, refs, head: parent.head };
    const ids = copyCommits(w, target, mine, Object.values(refs));
    w.github.parents[mine] = target;
    env.emit({ type: "place", repo: mine, how: "fork" });
    env.emit({ type: "transfer", from: target, to: mine, ids });
    env.out(`✓ Created fork ${mine}`);
  }
  if (clone) cloneRepo(env, mine);
};

const ghClone: TopHandler = (env, argv) => {
  if (argv.length !== 1 || argv[0].startsWith("-")) fail("sim.not-supported", 2, "Name one repository to clone, like: gh repo clone you/lumen");
  cloneRepo(env, known(env, argv[0]));
};

const REPO: Record<string, TopHandler> = { fork, clone: ghClone };

export const repo: TopHandler = (env, argv) => {
  const [sub, ...rest] = argv;
  if (sub !== undefined && Object.hasOwn(REPO, sub)) return REPO[sub](env, rest);
  if (sub === "sync") fail("sim.not-yet", 2, 'The simulator does not have "gh repo sync" yet.');
  fail("sim.not-supported", 2, "The simulator's gh repo knows: gh repo fork, gh repo clone.");
};
