import { parity, stateOnly } from "../helpers/parity.mjs";
import { CLONED, GITHUB } from "../helpers/seed.mjs";

parity("start: the project only on GitHub", [], { scenario: GITHUB });
// Status, branch -a and log decorations with remote labels come with git remote (Task 3).
parity("start: cloned from your fork, upstream fetched", [stateOnly("git reflog"), stateOnly("git status"), stateOnly("git log --oneline --all")], { scenario: CLONED, noRefusals: true });
parity("git outside a project says it is not a repository", ["git status", "git log", "git switch -c fix"], { scenario: GITHUB, noRefusals: true });
