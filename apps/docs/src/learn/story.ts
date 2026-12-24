// Reads the terminal examples of a book page: you type a command, change a file, solve a conflict, or a teammate pushes.
export type Happening =
  | { kind: "run"; line: string }
  | { kind: "edit"; path: string; from: string; to: string }
  | { kind: "solve"; path: string; text: string }
  | { kind: "push"; by: string; repo: string; branch: string; path: string; from: string; to: string; message: string };

export const WORDS = ["edit", "solve", "jonas", "mira"]; // a line that starts with one of these is not a command

// "edit path|from|to", "solve path|the line you decided on", "jonas path|from|to|message", "mira you/lumen:branch path|from|to|message"
export function happening(line: string): Happening {
  const [, word, rest] = /^(\S+) (.*)$/.exec(line) ?? [];
  if (!WORDS.includes(word)) return { kind: "run", line };
  const [, repo = "lumen-dev/lumen", branch = "main", what] = /^(?:([\w-]+\/[\w-]+):([\w-]+) )?(.*)$/.exec(rest)!, parts = what.split("|");
  if (parts.length !== { edit: 3, solve: 2 }[word] && (parts.length !== 4 || word === "edit" || word === "solve")) throw new Error(`cannot read: ${line}`);
  const [path, from, to, message] = parts;
  if (word === "edit") return { kind: "edit", path, from, to };
  return word === "solve" ? { kind: "solve", path, text: from } : { kind: "push", by: word, repo, branch, path, from, to, message };
}

// The new text of a file. An empty "from" writes a new file.
export function changed(text: string | undefined, { path, from, to }: { path: string; from: string; to: string }): string {
  if (!from) return to + "\n";
  if (!text?.includes(from)) throw new Error(`${path} has no "${from}"`);
  return text.replace(from, () => to);
}

const BLOCK = /^<{7} [\s\S]*?^>{7} .*\n/m;
export function solved(text: string | undefined, { path, text: answer }: { path: string; text: string }): string {
  if (!text || !BLOCK.test(text)) throw new Error(`${path} has no conflict`);
  return text.replace(BLOCK, () => answer + "\n");
}

export interface Example { runs: { line: string; out: string[] }[]; happens: string[]; skip?: string }

// Every console block, as commands with the output that the page shows. Its first line can also say what happens before it.
export function examples(mdx: string): Example[] {
  return [...mdx.matchAll(/^( *)```console(.*)\n([\s\S]*?)^ *```$/gm)].map(([, indent, meta, body]) => {
    const runs: Example["runs"] = [], said = [...meta.matchAll(/([a-z-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]);
    for (const line of body.split("\n").slice(0, -1).map((l) => l.slice(indent.length))) {
      if (line.startsWith("$ ")) runs.push({ line: line.slice(2), out: [] });
      else if (runs.length) runs.at(-1)!.out.push(line);
      else throw new Error(`a console block starts with "$ ", not with: ${line}`);
    }
    return { runs, happens: said.filter(([k]) => WORDS.includes(k)).map(([k, v]) => `${k} ${v}`), skip: said.find(([k]) => k === "not-run")?.[1] };
  });
}

// All that happens on a page up to a place in its text.
export const before = (mdx: string, place: number): string[] => examples(mdx.slice(0, place)).filter((e) => e.skip === undefined).flatMap((e) => [...e.happens, ...e.runs.map((r) => r.line)]);
