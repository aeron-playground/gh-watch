import { parity } from "../helpers/parity.mjs";
import { CLONED, GITHUB } from "../helpers/seed.mjs";

parity("start: the project only on GitHub", [], { scenario: GITHUB });
parity("start: cloned from your fork, upstream fetched", ["git reflog", "git status", "git log --oneline --all", "git branch -a"], { scenario: CLONED, noRefusals: true });
parity("git outside a project says it is not a repository", ["git status", "git log", "git switch -c fix"], { scenario: GITHUB, noRefusals: true });
