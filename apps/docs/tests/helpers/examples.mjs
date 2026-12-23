// Finds the terminal examples of a book page, and runs them in real git.
import { openReal } from "../../../../packages/git-sim/tests/helpers/real.mjs";

const attrs = (meta) => Object.fromEntries([...meta.matchAll(/([a-z-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));

// Every console block, as commands with the output that the page shows.
export function examples(mdx) {
  return [...mdx.matchAll(/^( *)```console(.*)\n([\s\S]*?)^ *```$/gm)].map(([, indent, meta, body]) => {
    const runs = [];
    for (const line of body.split("\n").slice(0, -1).map((l) => l.slice(indent.length))) {
      if (line.startsWith("$ ")) runs.push({ line: line.slice(2), out: [] });
      else if (runs.length) runs.at(-1).out.push(line);
      else throw new Error(`a console block starts with "$ ", not with: ${line}`);
    }
    return { ...attrs(meta), runs };
  });
}

const trim = (text) => text.split("\n").map((l) => l.trimEnd()).join("\n").replace(/^\n+|\n+$/g, ""); // a space in front stays, it means something in git status -s
const T0 = 1797552000;

// Runs a page's blocks in order. Gives each command with the page's output and git's.
export function runAll(mdx, { scenario, before = [] }) {
  const real = openReal(scenario), all = [];
  let minute = scenario.seed.length;
  const run = (line) => real.run(`{ ${line.replaceAll("/home/you", real.home)}\n} 2>&1`, T0 + 60 * minute++); // together, so the lines stand in the order of a terminal
  const edit = (words) => {
    const [path, from, to] = words.split("|"), was = real.read(path);
    if (!was.includes(from)) throw new Error(`${path} has no "${from}"`);
    real.edit(path, was.replace(from, to));
    minute++; // as in the simulator, so a commit has the same id in a picture
  };
  const plain = (text) => text.replaceAll(`file://${real.home}/gh/`, "https://github.com/").replaceAll(real.home, "/home/you");
  try {
    for (const b of before) if (b.startsWith("edit ")) edit(b.slice(5)); else { const r = run(b); if (r.code) throw new Error(`before: ${b}\n${r.out}`); }
    for (const { runs, edit: change, "not-run": why } of examples(mdx)) {
      if (change) edit(change);
      if (why !== undefined) continue;
      for (const { line, out } of runs) {
        const r = run(line);
        all.push({ line, page: trim(out.join("\n")), git: trim(plain(r.out)) });
      }
    }
  } finally { real.close(); }
  return all;
}

export const check = (mdx, opts) => runAll(mdx, opts).filter((r) => r.page !== r.git).map((r) => `$ ${r.line}\n--- page\n${r.page}\n--- git\n${r.git}`);
