import { fail, nearest, type TopHandler } from "../cli.ts";
import { LOGIN } from "../world.ts";
import { REPO, repo } from "./repo.ts";

const auth: TopHandler = (env, argv) => {
  if (argv.length !== 1 || argv[0] !== "status") fail("sim.not-supported", 2, "The simulator's gh auth knows only: gh auth status");
  env.out("github.com");
  env.out(`  ✓ Logged in to github.com account ${LOGIN} (in this simulator)`);
};

// Pretend gh: what gh does, done inside the simulator. The real gh never runs. later.ts adds pr.
export const GH: Record<string, TopHandler> = { repo, auth };
export const GH_WORDS: Record<string, string[]> = { repo: Object.keys(REPO), auth: ["status"] }; // what help lists

export const gh: TopHandler = (env, argv) => {
  const [sub, ...rest] = argv;
  if (sub === undefined) fail("sim.not-supported", 2, "Type a command after gh, for example: gh repo fork lumen-dev/lumen");
  if (Object.hasOwn(GH, sub)) return GH[sub](env, rest);
  fail("gh.unknown", 1, `unknown command "${sub}" for "gh"`, ...didYouMean(sub, Object.keys(GH)));
};

// gh's own help for a mistyped word: the closest names, after a blank line.
export function didYouMean(word: string, names: string[]): string[] {
  const near = nearest(word, names);
  return near.length ? ["", "Did you mean this?", ...near.map((n) => "\t" + n)] : [];
}

// A gh word that is not one of these: a typo names the closest, anything else gets a note.
export function unknownSub(group: string, sub: string, names: string[]): never {
  const near = didYouMean(sub, names);
  if (near.length) fail("gh.unknown", 1, `unknown command "${sub}" for "gh ${group}"`, ...near);
  fail("sim.not-supported", 2, `The simulator's gh ${group} knows: ${names.join(", ")}.`);
}
