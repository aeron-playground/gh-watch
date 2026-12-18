import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const T0 = 1797552000;
const CONFIG = ["[init]", "\tdefaultBranch = main", "[diff]", "\trenames = false", "[log]", "\tdecorate = short",
  "[advice]", "\tdetachedHead = false", "[gc]", "\tauto = 0", "[core]", "\tautocrlf = false", ""].join("\n");

// A real git repository in a temp folder, cut off from this machine's git settings.
export function openReal(scenario) {
  const home = mkdtempSync(join(tmpdir(), "git-sim-"));
  const dir = join(home, "lumen");
  mkdirSync(dir);
  writeFileSync(join(home, "gitconfig"), CONFIG);
  const env = (who, clock) => ({
    PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: home, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(home, "gitconfig"),
    LC_ALL: "C", TZ: "UTC", GIT_EDITOR: "true", GIT_PAGER: "cat", GIT_TERMINAL_PROMPT: "0",
    GIT_AUTHOR_NAME: who.name, GIT_AUTHOR_EMAIL: who.email, GIT_COMMITTER_NAME: who.name, GIT_COMMITTER_EMAIL: who.email,
    GIT_AUTHOR_DATE: `${clock} +0000`, GIT_COMMITTER_DATE: `${clock} +0000`,
  });
  const sh = (line, who, clock, cwd = dir) => {
    const r = spawnSync("sh", ["-c", line], { cwd, env: env(who, clock), encoding: "utf8" });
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
  must(sh("git init -q", scenario.user, T0));
  scenario.seed.forEach((c, i) => {
    for (const [path, text] of Object.entries(c.files)) edit(path, text);
    writeFileSync(join(home, "message"), c.message + "\n");
    must(sh("git add -A && git commit -q -F ../message", c.by, T0 + 60 * i));
  });
  return {
    dir, home,
    run: (line, clock) => sh(line, scenario.user, clock),
    runIn: (cwd, line) => sh(line, scenario.user, T0, cwd),
    edit,
    close: () => rmSync(home, { recursive: true, force: true }),
  };
}
