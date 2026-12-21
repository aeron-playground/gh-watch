import { join } from "node:path";
import { existsSync } from "node:fs";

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
  throw new Error(`realGh does not know: ${line}`);
}
