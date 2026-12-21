import { fail, type Env } from "./cli.ts";
import { cleanText, pathProblem } from "./files.ts";
import { commitAt, filesAt, putBlob, putCommit, putTree } from "./objects.ts";
import { headMoved } from "./github.ts";
import { LAPTOP } from "./world.ts";

export interface PushAction { type: "push"; by: string; repo: string; branch: string; message: string; files: Record<string, string | null> }

// Someone else pushes one commit straight to a branch on GitHub, as a teammate would.
export function teammatePush(env: Env, a: PushAction): void {
  const w = env.world;
  const bad = (why: string): never => fail("sim.bad-action", 2, why);
  if (typeof a.by !== "string" || !Object.hasOwn(w.people, a.by)) bad(`There is no one called ${a.by} in this world.`);
  if (typeof a.repo !== "string" || a.repo === LAPTOP || !Object.hasOwn(w.repos, a.repo)) bad(`There is no project ${a.repo} on GitHub.`);
  const hosted = w.repos[a.repo], full = `refs/heads/${a.branch}`;
  if (typeof a.branch !== "string" || !Object.hasOwn(hosted.refs, full)) bad(`${a.repo} has no branch ${a.branch}.`);
  if (typeof a.message !== "string" || !a.message.trim()) bad("A push needs a commit message.");
  if (!a.files || typeof a.files !== "object" || !Object.keys(a.files).length) bad("A push needs at least one file.");
  const tip = hosted.refs[full];
  const blobs: Record<string, string> = { ...filesAt(w.objects, tip) };
  for (const [path, text] of Object.entries(a.files)) {
    if (text === null) {
      if (!Object.hasOwn(blobs, path)) bad(`${path} is not in ${a.repo}, so it cannot be deleted.`);
      delete blobs[path];
      continue;
    }
    if (typeof text !== "string") bad("A file's text must be a string, or null to delete it.");
    const others = { ...blobs };
    delete others[path];
    const problem = pathProblem(path, others, {});
    if (problem) bad(problem.note);
    blobs[path] = putBlob(w.objects, cleanText(text));
  }
  const tree = putTree(w.objects, blobs);
  if (tree === commitAt(w.objects, tip).tree) bad("This push changes no file.");
  const who = { name: w.people[a.by].name, email: w.people[a.by].email, time: w.clock };
  const id = putCommit(w.objects, { tree, parents: [tip], author: who, committer: who, message: a.message.replace(/\s+$/, "") + "\n" });
  hosted.commits[id] = 1;
  hosted.refs[full] = id;
  headMoved(env, a.repo, a.branch, false);
}
