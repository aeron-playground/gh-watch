import { fail, type TopHandler } from "../cli.ts";
import { LOGIN } from "../world.ts";
import { repo } from "./repo.ts";

const auth: TopHandler = (env, argv) => {
  if (argv.length !== 1 || argv[0] !== "status") fail("sim.not-supported", 2, "The simulator's gh auth knows only: gh auth status");
  env.out("github.com");
  env.out(`  ✓ Logged in to github.com account ${LOGIN} (in this simulator)`);
};

const pr: TopHandler = () => fail("sim.not-yet", 2, 'The simulator does not have "gh pr" yet.');

// Pretend gh: what gh does, done inside the simulator. The real gh never runs.
export const GH: Record<string, TopHandler> = { repo, auth, pr };

export const gh: TopHandler = (env, argv) => {
  const [sub, ...rest] = argv;
  if (sub === undefined) fail("sim.not-supported", 2, "Type a command after gh, for example: gh repo fork lumen-dev/lumen");
  if (Object.hasOwn(GH, sub)) return GH[sub](env, rest);
  fail("gh.unknown", 1, `unknown command "${sub}" for "gh"`);
};
