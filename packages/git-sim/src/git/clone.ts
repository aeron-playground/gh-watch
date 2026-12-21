import { fail, type Env, type TopHandler } from "../cli.ts";
import { copyCommits } from "../copy.ts";
import { blobText, filesAt } from "../objects.ts";
import { laptopOf, slugOf } from "../places.ts";
import { HOME, LAPTOP, NO_ID, WORK_DIR, type IndexEntry, type Repo } from "../world.ts";

const BRANCH = "refs/heads/";

// One remote's labels: a label for each branch the hosted repo has, and <remote>/HEAD.
export function labelAll(env: Env, to: Repo, remote: string, slug: string): string[] {
  const from = env.world.repos[slug], tips: string[] = [];
  for (const [ref, id] of Object.entries(from.refs)) {
    if (!ref.startsWith(BRANCH)) continue;
    to.refs[`refs/remotes/${remote}/${ref.slice(BRANCH.length)}`] = id;
    tips.push(id);
  }
  const sym = (to.sym ??= {});
  if (from.head.startsWith(BRANCH)) sym[`refs/remotes/${remote}/HEAD`] ??= `refs/remotes/${remote}/${from.head.slice(BRANCH.length)}`;
  const ids = copyCommits(env.world, slug, LAPTOP, tips);
  if (ids.length) env.emit({ type: "transfer", from: slug, to: LAPTOP, ids });
  return ids;
}

// Makes the project folder from a hosted repo, as git clone does. The address is kept as typed.
export function cloneInto(env: Env, address: string, slug: string, folder: string): void {
  const w = env.world;
  if (w.cwd === WORK_DIR) fail("sim.not-supported", 2, "The simulator clones only into your home folder. Type cd .. first.");
  if (w.cwd !== HOME) fail("sim.not-supported", 2, "Type cd ~ first, then clone.");
  if (folder === "lumen" && laptopOf(w)) fail("clone.exists", 128, "fatal: destination path 'lumen' already exists and is not an empty directory.");
  const hosted = w.repos[slug];
  if (!hosted) fail("clone.not-found", 128, `Cloning into '${folder}'...`, "remote: Repository not found.", `fatal: repository '${address.replace(/\/$/, "")}/' not found`);
  if (folder !== "lumen") fail("sim.not-supported", 2, "The simulator keeps the project in a folder called lumen.");
  env.err(`Cloning into '${folder}'...`);
  const branch = hosted.head.slice(BRANCH.length), tip = hosted.refs[hosted.head];
  const files: Record<string, string> = {};
  const index: Record<string, IndexEntry> = {};
  for (const [path, id] of Object.entries(filesAt(w.objects, tip))) { files[path] = blobText(w.objects, id); index[path] = { id }; }
  const laptop: Repo = {
    commits: {}, refs: { [hosted.head]: tip }, head: hosted.head, remotes: { origin: address },
    track: { [branch]: { remote: "origin", merge: hosted.head } },
    work: { files, index, reflog: [{ from: NO_ID, to: tip, text: `clone: from ${address}` }], stash: [], dirs: [] },
  };
  w.repos[LAPTOP] = laptop;
  env.emit({ type: "place", repo: LAPTOP, how: "clone" });
  labelAll(env, laptop, "origin", slug);
}

// git clone <address> [lumen]. The shell stays where it is.
export const clone: TopHandler = (env, argv) => {
  if (argv.some((a) => a.startsWith("-"))) fail("sim.not-supported", 2, "The simulator's git clone takes no options. Type: git clone https://github.com/you/lumen.git");
  if (argv.length === 0 || argv.length > 2) fail("sim.not-supported", 2, "Type the address after git clone, like: git clone https://github.com/you/lumen.git");
  const slug = slugOf(argv[0]);
  if (!slug) fail("sim.not-supported", 2, "The simulator has only GitHub. Clone an address that starts with https://github.com/");
  cloneInto(env, argv[0], slug, argv[1]?.replace(/\/+$/, "") ?? slug.split("/")[1]);
};
