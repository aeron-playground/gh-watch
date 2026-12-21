import { parity, stateOnly } from "../helpers/parity.mjs";
import { GITHUB } from "../helpers/seed.mjs";

parity("clone: fork, then clone with git, then cd", ["gh repo fork lumen-dev/lumen", "git clone https://github.com/you/lumen.git", "ls", "cd lumen", "git status",
  "git branch -a", "git log --oneline", "git reflog", "git remote -v", "cd .. && git clone https://github.com/you/lumen.git"], { scenario: GITHUB, noRefusals: true });
parity("clone: gh repo clone of a fork adds upstream", ["gh repo fork lumen-dev/lumen", "gh repo clone you/lumen", "cd lumen", "git remote -v", "git branch -a",
  "git status"], { scenario: GITHUB, noRefusals: true });
parity("clone: fork --clone in one step", ["gh repo fork lumen-dev/lumen --clone", "cd lumen && git status", "gh repo fork",
  "git remote -v"], { scenario: GITHUB, noRefusals: true });
parity("clone: the original, with no fork", ["git clone https://github.com/lumen-dev/lumen", "cd lumen", "git remote -v", "git status", "git log --oneline -1",
  "cd ..", stateOnly("git clone https://github.com/lumen-dev/lumne.git"), "git clone https://github.com/lumen-dev/lumen.git lumen"], { scenario: GITHUB, noRefusals: true });
