// Runs the terminal examples of a book page in real git.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { changed, examples, happening, solved } from "../../src/learn/story.ts";
import { realAct } from "../../../../packages/git-sim/tests/helpers/github.mjs";
import { openReal } from "../../../../packages/git-sim/tests/helpers/real.mjs";

const trim = (text) => text.split("\n").map((l) => l.replace(/^[^]*\r/, "").trimEnd()).join("\n").replace(/^\n+|\n+$/g, ""); // a space in front stays, it means something in git status -s
const T0 = 1797552000;
const LINES = `eval "$(stdbuf -oL env | grep -E '^(LD_PRELOAD|_STDBUF_O)=' | sed 's/^/export /')"`; // git sends each line at once, as to a terminal
const EDITOR = "if git config core.editor > /dev/null; then unset GIT_EDITOR; fi"; // a page can bring its own editor

// Runs a page's blocks in order. Gives each command with the page's output and git's, and every commit that was there.
export function play(mdx, { scenario, before = [] }) {
  const real = openReal(scenario), all = [];
  let minute = scenario.seed.length;
  const run = (line) => real.run(`${LINES}; ${EDITOR}; { ${line.replaceAll("/home/you", real.home)}\n} 2>&1`, T0 + 60 * minute++); // together, so the lines stand in the order of a terminal
  const read = (path) => { try { return real.read(path); } catch { return undefined; } };
  const happen = (line) => { // each one takes a minute, as in the simulator, so a commit has the same id in a picture
    const h = happening(line);
    if (h.kind === "run") { const r = run(line); if (r.code) throw new Error(`before: ${line}\n${r.out}`); return; }
    if (h.kind === "push") {
      const { by, repo, branch, path, message } = h, was = real.runIn(real.home, `git --git-dir=gh/${repo}.git show ${branch}:${path}`);
      realAct(real, { type: "push", by, repo, branch, message, files: { [path]: changed(was.code ? undefined : was.out, h) } }, { people: scenario.people, clock: T0 + 60 * minute });
    } else real.edit(h.path, h.kind === "edit" ? changed(read(h.path), h) : solved(read(h.path), h));
    minute++;
  };
  const plain = (text) => text.replaceAll(`file://${real.home}/gh/`, "https://github.com/").replaceAll(real.home, "/home/you");
  try {
    before.forEach(happen);
    for (const { runs, happens } of examples(mdx).filter((e) => e.skip === undefined)) {
      happens.forEach(happen);
      for (const { line, out } of runs) {
        const r = run(line);
        all.push({ line, page: trim(out.join("\n")), git: trim(plain(r.out)) });
      }
    }
    const repos = ["lumen/.git", "gh/lumen-dev/lumen.git", "gh/you/lumen.git"].filter((d) => existsSync(join(real.home, d)));
    return { said: all, ids: repos.flatMap((d) => real.runIn(real.home, `git --git-dir=${d} rev-list --all --reflog`).out.trim().split("\n")) };
  } finally { real.close(); }
}

export const runAll = (mdx, opts) => play(mdx, opts).said;
