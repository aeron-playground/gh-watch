import { join } from "node:path";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const LOGIN = "you";
// The same reading of a repo word as the simulator's gh: owner/name, an address, or one of yours.
function slugFrom(word) {
  const m = word.match(/github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?\/?$/);
  if (m) return `${m[1]}/${m[2]}`;
  return word.includes("/") ? word.replace(/\.git$/, "") : `${LOGIN}/${word}`;
}

// Does with plain git what a gh line that exited 0 did in the simulator. The real gh never runs.
export function realGh(real, line, world) {
  const words = line.trim().split(/\s+/);
  if (words[0] !== "gh" || /&&|;/.test(line)) throw new Error(`script error: put a gh line on its own: ${line}`);
  const [, group, cmd, ...rest] = words;
  const parents = world.github.parents;
  const must = (r) => { if (r.code !== 0) throw new Error(`realGh: ${line}: ${r.err}`); };
  const clone = (slug) => {
    must(real.run(`git clone -q https://github.com/${slug}.git`, world.clock));
    if (parents[slug]) must(real.runIn(join(real.cwd(), "lumen"), `git remote add upstream https://github.com/${parents[slug]}.git && git fetch -q upstream`));
  };
  if (group === "auth") return;
  if (group === "repo" && cmd === "fork") {
    const word = rest.find((w) => !w.startsWith("-"));
    let target = word ? slugFrom(word) : null;
    if (!target) {
      const url = real.runIn(join(real.cwd()), "git config remote.origin.url").out.trim();
      target = slugFrom(url.replace(`file://${real.home}/gh/`, "https://github.com/"));
    }
    target = parents[target] ?? target;
    const mine = `${LOGIN}/${target.split("/")[1]}`;
    if (!existsSync(join(real.home, "gh", `${mine}.git`))) must(real.runIn(real.home, `git clone -q --bare gh/${target}.git gh/${mine}.git`));
    real.parents[mine] = target;
    if (rest.includes("--clone")) clone(mine);
    return;
  }
  if (group === "repo" && cmd === "clone") return clone(slugFrom(rest[0]));
  if (group === "pr" && cmd === "merge") return realMerge(real, Number(rest[0]), ["merge", "squash", "rebase"].find((h) => rest.includes(`--${h}`)), world.maintainer, world);
  if (group === "pr") return realPr(real, cmd, rest, must);
  if (group === "repo" && cmd === "sync") { // GitHub moves the fork's branch: a fetch into the bare fork
    const slug = slugFrom(rest.find((w) => !w.startsWith("-"))), from = join(real.home, "gh", `${parents[slug]}.git`);
    const r = real.runIn(real.home, `git --git-dir=gh/${slug}.git fetch -q ${from} ${rest.includes("--force") ? "+" : ""}main:main`);
    if (rest.includes("--force")) must(r); // without --force a fork that is ahead stays as it is
    return;
  }
  throw new Error(`realGh does not know: ${line}`);
}

// A teammate's push on the real side: a scratch clone, the same files and commit, then a push.
export function realAct(real, action, world) {
  if (action.type === "merge-pr") return realMerge(real, action.pr, action.how, action.by, world);
  if (action.type === "close-pr" || action.type === "review") return; // only GitHub's records change
  if (action.type !== "push") throw new Error(`realAct does not know the action ${action.type}`);
  const who = world.people[action.by];
  const scratch = join(real.home, ".sim", "scratch");
  const must = (r) => { if (r.code !== 0) throw new Error(`realAct: ${JSON.stringify(action)}: ${r.err}`); };
  rmSync(scratch, { recursive: true, force: true });
  must(real.runAs(real.home, `git clone -q gh/${action.repo}.git .sim/scratch && git -C .sim/scratch switch -q ${action.branch}`, who, world.clock));
  for (const [path, text] of Object.entries(action.files)) {
    const full = join(scratch, path);
    if (text === null) rmSync(full); else { mkdirSync(dirname(full), { recursive: true }); writeFileSync(full, text); }
  }
  writeFileSync(join(real.home, ".sim", "message"), action.message + "\n");
  must(real.runAs(scratch, `git add -A && git commit -q -F ../message && git push -q origin ${action.branch}`, who, world.clock));
  rmSync(scratch, { recursive: true, force: true }); // then the scratch goes
}

// gh pr on the real side, where only create and checkout matter.
function realPr(real, cmd, rest, must) {
  const dir = real.cwd();
  const git = (line) => real.runIn(dir, line);
  const slugOf = (url) => slugFrom(url.trim().replace(`file://${real.home}/gh/`, "https://github.com/"));
  if (cmd === "create") { // records the PR's head for later steps
    const b = git("git symbolic-ref --short HEAD").out.trim();
    const remote = git(`git config branch.${b}.remote`).out.trim();
    real.prs.push({ repo: slugOf(git(`git config remote.${remote}.url`).out), branch: git(`git config branch.${b}.merge`).out.trim().replace("refs/heads/", "") });
    return;
  }
  if (cmd !== "checkout") return; // view, list and status change nothing
  const head = real.prs[Number(rest[0].replace("#", "")) - 1], b = head.branch; // checkout fetches and switches
  const urls = git("git config --get-regexp '^remote\\..*\\.url$'").out.trim().split("\n").map((l) => l.split(" "));
  const remote = urls.find(([, url]) => slugOf(url) === head.repo)[0].split(".")[1];
  must(git(`git fetch -q ${remote} ${b}`));
  if (git(`git rev-parse -q --verify refs/heads/${b}`).code !== 0) return must(git(`git switch -q --track ${remote}/${b}`));
  must(git(`git switch -q ${b}`));
  git(`git merge-base --is-ancestor ${b} ${remote}/${b} && git merge -q --ff-only ${remote}/${b}`);
}

// GitHub's merge button on the real side: a scratch clone of the base, with the PR's branch fetched.
function realMerge(real, n, how, by, world) {
  const head = real.prs[n - 1], pr = world.github.prs.find((p) => p.number === n); // the title and body are pretend gh's
  const base = real.parents[head.repo] ?? head.repo, who = world.people[by];
  const scratch = join(real.home, ".sim", "scratch");
  const must = (r) => { if (r.code !== 0) throw new Error(`realMerge: #${n} ${how}: ${r.err}`); };
  const message = how === "merge" ? `Merge pull request #${n} from ${head.repo.split("/")[0]}/${head.branch}\n\n${pr.title}\n` : `${pr.title} (#${n})\n${pr.body ? `\n${pr.body}\n` : ""}`;
  rmSync(scratch, { recursive: true, force: true });
  writeFileSync(join(real.home, ".sim", "message"), message);
  must(real.runAs(real.home, `git clone -q gh/${base}.git .sim/scratch`, who, world.clock));
  must(real.runAs(scratch, `git fetch -q ${join(real.home, "gh", `${head.repo}.git`)} ${head.branch}`, who, world.clock));
  const you = world.user;
  const steps = { // merge, squash or cherry-picks, then a push
    merge: "git merge -q --no-ff -F ../message FETCH_HEAD",
    squash: `git merge -q --squash FETCH_HEAD && GIT_AUTHOR_NAME='${you.name}' GIT_AUTHOR_EMAIL='${you.email}' git commit -q -F ../message`,
    rebase: "for c in $(git rev-list --reverse HEAD..FETCH_HEAD); do git cherry-pick $c >/dev/null || exit 1; done",
  };
  must(real.runAs(scratch, `${steps[how]} && git push -q origin HEAD`, who, world.clock));
  rmSync(scratch, { recursive: true, force: true });
}
