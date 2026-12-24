import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const T0 = 1797552000;
const config = (home) => ["[init]", "\tdefaultBranch = main", "[diff]", "\trenames = false", "[log]", "\tdecorate = short",
  "[advice]", "\tdetachedHead = false", "[gc]", "\tauto = 0", "[core]", "\tautocrlf = false", `\thooksPath = ${home}/.sim/hooks`,
  // GitHub addresses lead to bare repos in this folder, so nothing goes over the network.
  `[url "file://${home}/gh/"]`, "\tinsteadOf = https://github.com/", "\tinsteadOf = git@github.com:", ""].join("\n");
// Git writes the rewritten address into pull's merge message, so this puts GitHub's back first.
const hook = (home) => `#!/bin/sh\nsed -i "s|file://${home}/gh/|https://github.com/|g" "$1"\n`;

// Real git in a temp folder: GitHub as bare repos and maybe a laptop clone, cut off from this machine.
export function openReal(scenario) {
  const home = mkdtempSync(join(tmpdir(), "git-sim-"));
  const dir = join(home, "lumen");
  const start = scenario.start ?? "laptop";
  // The harness's own files sit in a hidden folder, so ls in the home folder shows only the project.
  const own = join(home, ".sim");
  mkdirSync(join(own, "hooks"), { recursive: true });
  writeFileSync(join(own, "gitconfig"), config(home));
  writeFileSync(join(own, "hooks", "prepare-commit-msg"), hook(home));
  chmodSync(join(own, "hooks", "prepare-commit-msg"), 0o755);
  const env = (who, clock) => ({
    PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: home, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(own, "gitconfig"),
    LC_ALL: "C", TZ: "UTC", GIT_EDITOR: "true", GIT_PAGER: "cat", GIT_TERMINAL_PROMPT: "0",
    GIT_ALLOW_PROTOCOL: "file", // real git here may reach only local files, never the network
    GIT_CEILING_DIRECTORIES: dirname(home), // the search for .git stops here, not at the temp disk's edge
    GIT_AUTHOR_NAME: who.name, GIT_AUTHOR_EMAIL: who.email, GIT_COMMITTER_NAME: who.name, GIT_COMMITTER_EMAIL: who.email,
    GIT_AUTHOR_DATE: `${clock} +0000`, GIT_COMMITTER_DATE: `${clock} +0000`,
  });
  // bash, because the learner's shell lines follow bash's rules and words.
  const sh = (line, who, clock, cwd) => {
    const r = spawnSync("bash", ["--noprofile", "--norc", "-c", line], { cwd, env: env(who, clock), encoding: "utf8" });
    return { out: r.stdout, err: r.stderr, code: r.status };
  };
  const edit = (path, text) => {
    const full = join(dir, path);
    if (text !== null) { mkdirSync(dirname(full), { recursive: true }); writeFileSync(full, text); return; }
    rmSync(full);
    // The simulator has no empty folders, so the real side drops them too.
    for (let up = dirname(full); up !== dir && readdirSync(up).length === 0; up = dirname(up)) rmdirSync(up);
  };
  const must = (r) => { if (r.code !== 0) throw new Error("real git setup failed: " + r.err); };
  const clock = T0 + 60 * (scenario.seed.length - 1);

  // The seed is committed where the laptop would be, then moved to GitHub when the start says so.
  mkdirSync(dir);
  must(sh("git init -q", scenario.user, T0, dir));
  scenario.seed.forEach((c, i) => {
    for (const [path, text] of Object.entries(c.files)) edit(path, text);
    writeFileSync(join(own, "message"), c.message + "\n");
    must(sh("git add -A && git commit -q -F ../.sim/message", c.by, T0 + 60 * i, dir));
  });
  let cwd = dir;
  if (start !== "laptop") {
    must(sh("git clone -q --bare lumen gh/lumen-dev/lumen.git && rm -rf lumen", scenario.user, clock, home));
    cwd = home;
  }
  if (start === "cloned") {
    must(sh("git clone -q --bare gh/lumen-dev/lumen.git gh/you/lumen.git && git clone -q https://github.com/you/lumen.git", scenario.user, clock, home));
    must(sh("git remote add upstream https://github.com/lumen-dev/lumen.git && git fetch -q upstream", scenario.user, clock, dir));
    cwd = dir;
  }
  const here = join(own, "cwd");
  // Forks made so far: fork slug -> parent slug. The cloned start has one.
  const parents = start === "cloned" ? { "you/lumen": "lumen-dev/lumen" } : {};
  return {
    dir, home, parents, prs: [], // prs: each PR's head as { repo, branch }, by number - 1
    cwd: () => cwd,
    // Runs a line where the shell is now, and remembers where the line left it.
    run: (line, at) => {
      // The real gh would reach the real GitHub with this machine's login, so it never runs here.
      if (/(^|&&|;|\|)\s*gh(\s|$)/.test(line)) throw new Error(`the harness never runs gh: ${line}`);
      rmSync(here, { force: true });
      const r = sh(`${line}\n__rc=$?; pwd > ${here}; exit $__rc`, scenario.user, at, cwd);
      if (existsSync(here)) cwd = readFileSync(here, "utf8").trim();
      return r;
    },
    runIn: (where, line) => sh(line, scenario.user, T0, where),
    runAs: (where, line, who, clock) => sh(line, who, clock, where),
    edit,
    read: (path) => readFileSync(join(dir, path), "utf8"),
    close: () => rmSync(home, { recursive: true, force: true }),
  };
}
